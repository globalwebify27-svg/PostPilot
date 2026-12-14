import type { SocialPlatform } from '../../db/models/SocialAccount';
import { FacebookPublisher } from './facebook';
import { InstagramPublisher } from './instagram';
import type { PlatformPublisher, PublishInput, PublishResult } from './types';
import { YouTubePublisher } from './youtube';

const defaultPublishers: Record<SocialPlatform, PlatformPublisher> = {
  youtube: new YouTubePublisher(),
  facebook: new FacebookPublisher(),
  instagram: new InstagramPublisher(),
};

export async function dispatchPublish(
  input: PublishInput,
  publishers: Partial<Record<SocialPlatform, PlatformPublisher>> = defaultPublishers
): Promise<PublishResult> {
  const publisher = publishers[input.platform] ?? defaultPublishers[input.platform];
  if (!publisher) {
    throw new Error(`Unsupported publishing platform: ${input.platform}`);
  }
  return publisher.publish(input);
}
