import type { PlatformPublisher, PublishInput, PublishResult } from './types';

function formatHashtags(hashtags?: string[]): string {
  if (!hashtags || hashtags.length === 0) return '';
  return hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .join(' ');
}

export class TwitterPublisher implements PlatformPublisher {
  async publish(input: PublishInput): Promise<PublishResult> {
    const accessToken = input.account?.accessToken ?? process.env.TWITTER_ACCESS_TOKEN;

    if (!accessToken) {
      throw new Error('Twitter (X) credentials are not configured. Connect Twitter in Accounts.');
    }

    const videoRes = await fetch(input.videoUrl);
    if (!videoRes.ok) {
      throw new Error(`Failed to fetch video from Cloudinary (${videoRes.status})`);
    }
    const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

    const isImage = input.mediaType === 'image';
    const mediaMime = isImage ? 'image/jpeg' : 'video/mp4';
    const mediaCategory = isImage ? 'tweet_image' : 'tweet_video';

    // 1. INIT chunked media upload (v1.1 upload endpoint supports OAuth 2.0 Bearer with media.write)
    const initRes = await fetch(
      `https://upload.twitter.com/1.1/media/upload.json?command=INIT&total_bytes=${videoBuffer.length}&media_type=${encodeURIComponent(
        mediaMime
      )}&media_category=${mediaCategory}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const initData = (await initRes.json()) as { media_id_string?: string; error?: string };
    if (!initRes.ok || !initData.media_id_string) {
      throw new Error(`Twitter media INIT failed: ${initData.error ?? JSON.stringify(initData)}`);
    }
    const mediaId = initData.media_id_string;

    // 2. APPEND video bytes
    const form = new FormData();
    form.append('command', 'APPEND');
    form.append('media_id', mediaId);
    form.append('segment_index', '0');
    form.append(
      'media',
      new Blob([videoBuffer], { type: mediaMime }),
      isImage ? 'photo.jpg' : 'video.mp4'
    );

    const appendRes = await fetch('https://upload.twitter.com/1.1/media/upload.json', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    if (!appendRes.ok) {
      throw new Error(`Twitter media APPEND failed (${appendRes.status})`);
    }

    // 3. FINALIZE
    const finRes = await fetch(
      `https://upload.twitter.com/1.1/media/upload.json?command=FINALIZE&media_id=${mediaId}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!finRes.ok) {
      throw new Error(`Twitter media FINALIZE failed (${finRes.status})`);
    }

    // 4. Create Tweet via API v2
    const tagsText = formatHashtags(input.hashtags);
    const text = [input.title, input.caption || input.description, tagsText]
      .filter(Boolean)
      .join(' ')
      .slice(0, 280);

    const tweetRes = await fetch('https://api.twitter.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text,
        media: { media_ids: [mediaId] },
      }),
    });

    const tweetData = (await tweetRes.json()) as {
      data?: { id: string };
      detail?: string;
    };
    if (!tweetRes.ok || !tweetData.data?.id) {
      throw new Error(`Twitter post failed: ${tweetData.detail ?? JSON.stringify(tweetData)}`);
    }

    return {
      platformPostId: tweetData.data.id,
      publishedUrl: `https://x.com/i/web/status/${tweetData.data.id}`,
    };
  }
}
