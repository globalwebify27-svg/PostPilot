import type { PlatformPublisher, PublishInput, PublishResult } from './types';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatHashtags(hashtags?: string[]): string {
  if (!hashtags || hashtags.length === 0) return '';
  return hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .join(' ');
}

export class InstagramPublisher implements PlatformPublisher {
  async publish(input: PublishInput): Promise<PublishResult> {
    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    const igUserId = input.account?.externalAccountId ?? process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    const accessToken = input.account?.accessToken ?? process.env.INSTAGRAM_ACCESS_TOKEN;

    if (!igUserId || !accessToken) {
      throw new Error(
        'Instagram Professional credentials (INSTAGRAM_BUSINESS_ACCOUNT_ID, INSTAGRAM_ACCESS_TOKEN) are not configured'
      );
    }

    const tagsText = formatHashtags(input.hashtags);
    const baseCaption = input.caption || input.description || input.title;
    const fullCaption = [baseCaption, tagsText].filter(Boolean).join('\n\n');

    let containerId = input.existingContainerId ?? '';

    if (!containerId) {
      const containerParams: Record<string, string> =
        input.mediaType === 'image'
          ? {
              image_url: input.videoUrl,
              caption: fullCaption,
              access_token: accessToken,
            }
          : {
              media_type: 'REELS',
              video_url: input.videoUrl,
              caption: fullCaption,
              access_token: accessToken,
              ...(input.thumbnailUrl ? { cover_url: input.thumbnailUrl } : {}),
            };

      const createRes = await fetch(`https://graph.facebook.com/${version}/${igUserId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(containerParams).toString(),
      });

      const createData = (await createRes.json()) as { id?: string; error?: { message?: string } };
      if (!createRes.ok || !createData.id) {
        throw new Error(
          `Instagram container creation failed (${createRes.status}): ${createData.error?.message ?? JSON.stringify(createData)}`
        );
      }

      containerId = createData.id;
    }

    let ready = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const statusRes = await fetch(
        `https://graph.facebook.com/${version}/${containerId}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`
      );
      const statusData = (await statusRes.json()) as {
        status_code?: string;
        error?: { message?: string };
      };

      if (statusData.status_code === 'FINISHED' || statusData.status_code === 'PUBLISHED') {
        ready = true;
        break;
      }
      if (statusData.status_code === 'ERROR' || statusData.status_code === 'EXPIRED') {
        throw new Error(
          `Instagram media container processing failed (${statusData.status_code})${
            statusData.error?.message ? `: ${statusData.error.message}` : ''
          }`
        );
      }
      await sleep(2000);
    }

    if (!ready) {
      return {
        platformPostId: '',
        publishedUrl: '',
        pendingContainerId: containerId,
      };
    }

    const publishRes = await fetch(
      `https://graph.facebook.com/${version}/${igUserId}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          creation_id: containerId,
          access_token: accessToken,
        }).toString(),
      }
    );

    const publishData = (await publishRes.json()) as { id?: string; error?: { message?: string } };
    if (!publishRes.ok || !publishData.id) {
      throw new Error(
        `Instagram publish failed (${publishRes.status}): ${publishData.error?.message ?? JSON.stringify(publishData)}`
      );
    }

    return {
      platformPostId: publishData.id,
      publishedUrl:
        input.mediaType === 'image'
          ? `https://www.instagram.com/p/${publishData.id}/`
          : `https://www.instagram.com/reel/${publishData.id}/`,
    };
  }
}
