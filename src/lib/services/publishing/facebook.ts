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

    const endpoint = `https://graph.facebook.com/${version}/${pageId}/videos`;
    const body = new URLSearchParams({
      file_url: input.videoUrl,
      title: input.title,
      description: fullDescription,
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

    return {
      platformPostId: data.id,
      publishedUrl: `https://www.facebook.com/${pageId}/videos/${data.id}`,
    };
  }
}
