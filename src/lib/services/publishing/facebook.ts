import type { PlatformPublisher, PublishInput, PublishResult } from './types';

function formatHashtags(hashtags?: string[]): string {
  if (!hashtags || hashtags.length === 0) return '';
  return hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .join(' ');
}

export class FacebookPublisher implements PlatformPublisher {
  async publish(input: PublishInput): Promise<PublishResult> {
    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    const pageId = input.account?.externalAccountId ?? process.env.FACEBOOK_PAGE_ID;
    const accessToken = input.account?.accessToken ?? process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

    if (!pageId || !accessToken) {
      throw new Error(
        'Facebook Page credentials (FACEBOOK_PAGE_ID, FACEBOOK_PAGE_ACCESS_TOKEN) are not configured'
      );
    }

    const tagsText = formatHashtags(input.hashtags);
    const baseDescription = input.description || input.caption;
    const fullDescription = [baseDescription, tagsText].filter(Boolean).join('\n\n');

    if (input.mediaType === 'image') {
      const photoRes = await fetch(`https://graph.facebook.com/${version}/${pageId}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          url: input.videoUrl,
          caption: [input.title, fullDescription].filter(Boolean).join('\n\n'),
          access_token: accessToken,
        }).toString(),
      });
      const photoData = (await photoRes.json()) as { id?: string; error?: { message?: string } };
      if (!photoRes.ok || !photoData.id) {
        throw new Error(
          `Facebook Graph API photo error (${photoRes.status}): ${photoData.error?.message ?? JSON.stringify(photoData)}`
        );
      }
      return {
        platformPostId: photoData.id,
        publishedUrl: `https://www.facebook.com/photo/?fbid=${photoData.id}`,
      };
    }

    const endpoint = `https://graph.facebook.com/${version}/${pageId}/videos`;
    const body = new URLSearchParams({
      file_url: input.videoUrl,
      title: input.title,
      description: fullDescription,
      published: 'true',
      access_token: accessToken,
    });

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = (await response.json()) as { id?: string; error?: { message?: string } };
    if (!response.ok || !data.id) {
      throw new Error(
        `Facebook Graph API error (${response.status}): ${data.error?.message ?? JSON.stringify(data)}`
      );
    }

    // Upload custom thumbnail if provided
    if (input.thumbnailUrl) {
      try {
        const thumbRes = await fetch(input.thumbnailUrl);
        if (thumbRes.ok) {
          const thumbBuf = await thumbRes.arrayBuffer();
          const mimeType = thumbRes.headers.get('content-type') || 'image/jpeg';
          const thumbForm = new FormData();
          thumbForm.append('access_token', accessToken);
          thumbForm.append('is_preferred', 'true');
          thumbForm.append('source', new Blob([thumbBuf], { type: mimeType }), 'thumbnail.jpg');

          await fetch(`https://graph.facebook.com/${version}/${data.id}/thumbnails`, {
            method: 'POST',
            body: thumbForm,
          });
        }
      } catch {
        // Video is already published; don't fail the task if thumbnail attachment is rejected
      }
    }

    return {
      platformPostId: data.id,
      publishedUrl: `https://www.facebook.com/${pageId}/videos/${data.id}`,
    };
  }
}
