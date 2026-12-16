import type { PlatformPublisher, PublishInput, PublishResult } from './types';

function formatHashtags(hashtags?: string[]): string {
  if (!hashtags || hashtags.length === 0) return '';
  return hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .join(' ');
}

export class LinkedInPublisher implements PlatformPublisher {
  async publish(input: PublishInput): Promise<PublishResult> {
    const accessToken = input.account?.accessToken ?? process.env.LINKEDIN_ACCESS_TOKEN;
    const authorId = input.account?.externalAccountId ?? process.env.LINKEDIN_PERSON_URN;

    if (!accessToken || !authorId) {
      throw new Error('LinkedIn credentials are not configured. Connect LinkedIn in Accounts.');
    }

    const authorUrn = authorId.startsWith('urn:li:') ? authorId : `urn:li:person:${authorId}`;
    const videoRes = await fetch(input.videoUrl);
    if (!videoRes.ok) {
      throw new Error(`Failed to fetch video from Cloudinary (${videoRes.status})`);
    }
    const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

    const isImage = input.mediaType === 'image';

    // 1. Register upload
    const registerRes = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        registerUploadRequest: {
          recipes: [
            isImage
              ? 'urn:li:digitalmediaRecipe:feedshare-image'
              : 'urn:li:digitalmediaRecipe:feedshare-video',
          ],
          owner: authorUrn,
          serviceRelationships: [
            { relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' },
          ],
        },
      }),
    });

    const registerData = (await registerRes.json()) as {
      value?: {
        asset?: string;
        uploadMechanism?: {
          'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'?: { uploadUrl?: string };
        };
      };
      message?: string;
    };

    const uploadUrl =
      registerData.value?.uploadMechanism?.[
        'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'
      ]?.uploadUrl;
    const assetUrn = registerData.value?.asset;

    if (!registerRes.ok || !uploadUrl || !assetUrn) {
      throw new Error(`LinkedIn registerUpload failed: ${registerData.message ?? JSON.stringify(registerData)}`);
    }

    // 2. Upload video binary
    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: videoBuffer,
    });
    if (!uploadRes.ok) {
      throw new Error(`LinkedIn video upload failed (${uploadRes.status})`);
    }

    // 3. Create UGC Post
    const tagsText = formatHashtags(input.hashtags);
    const text = [input.title, input.description || input.caption, tagsText]
      .filter(Boolean)
      .join('\n\n');

    const postRes = await fetch('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: { text },
            shareMediaCategory: isImage ? 'IMAGE' : 'VIDEO',
            media: [{ status: 'READY', media: assetUrn, title: { text: input.title } }],
          },
        },
        visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
      }),
    });

    const postData = (await postRes.json()) as { id?: string; message?: string };
    if (!postRes.ok || !postData.id) {
      throw new Error(`LinkedIn post failed: ${postData.message ?? JSON.stringify(postData)}`);
    }

    return {
      platformPostId: postData.id,
      publishedUrl: `https://www.linkedin.com/feed/update/${postData.id}/`,
    };
  }
}
