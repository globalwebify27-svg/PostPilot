import { google } from 'googleapis';
import { Readable } from 'node:stream';
import type { PlatformPublisher, PublishInput, PublishResult } from './types';

export class YouTubePublisher implements PlatformPublisher {
  async publish(input: PublishInput): Promise<PublishResult> {
    if (input.mediaType === 'image') {
      throw new Error('YouTube only supports video uploads (not standalone photos)');
    }
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
    const redirectUri = process.env.YOUTUBE_REDIRECT_URI;
    const refreshToken = input.account?.refreshToken ?? process.env.YOUTUBE_REFRESH_TOKEN;

    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error('YouTube OAuth credentials are not configured');
    }

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    const youtube = google.youtube({ version: 'v3', auth: oauth2Client });

    const videoResponse = await fetch(input.videoUrl);
    if (!videoResponse.ok || !videoResponse.body) {
      throw new Error(`Failed to fetch video from Cloudinary (${videoResponse.status})`);
    }

    const arrayBuffer = await videoResponse.arrayBuffer();
    const stream = Readable.from(Buffer.from(arrayBuffer));

    const res = await youtube.videos.insert({
      part: ['snippet', 'status'],
      requestBody: {
        snippet: {
          title: input.title,
          description: input.description || input.caption,
          tags: input.tags?.length ? input.tags : undefined,
          categoryId: input.categoryId || '22',
        },
        status: {
          privacyStatus: input.privacyStatus || 'public',
        },
      },
      media: {
        mimeType: 'video/*',
        body: stream,
      },
    });

    const videoId = res.data.id;
    if (!videoId) {
      throw new Error('YouTube API did not return a video ID');
    }

    // Upload custom thumbnail if provided
    if (input.thumbnailUrl) {
      const thumbRes = await fetch(input.thumbnailUrl);
      if (thumbRes.ok) {
        const thumbBuf = Buffer.from(await thumbRes.arrayBuffer());
        await youtube.thumbnails.set({
          videoId,
          media: {
            mimeType: thumbRes.headers.get('content-type') || 'image/jpeg',
            body: Readable.from(thumbBuf),
          },
        });
      }
    }

    return {
      platformPostId: videoId,
      publishedUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }
}
