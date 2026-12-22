import type { YouTubePrivacyStatus } from '../../db/models/PublishingTask';
import type { ISocialAccount, SocialPlatform } from '../../db/models/SocialAccount';

export interface PublishInput {
  platform: SocialPlatform;
  mediaType?: 'video' | 'image';
  videoUrl: string;
  title: string;
  description: string;
  caption: string;
  tags?: string[];
  hashtags?: string[];
  instagramTags?: string[];
  categoryId?: string;
  privacyStatus?: YouTubePrivacyStatus;
  thumbnailUrl?: string;
  existingContainerId?: string | null;
  account?: ISocialAccount | null;
}

export interface PublishResult {
  platformPostId: string;
  publishedUrl: string;
  pendingContainerId?: string;
}

export interface PlatformPublisher {
  publish(input: PublishInput): Promise<PublishResult>;
}
