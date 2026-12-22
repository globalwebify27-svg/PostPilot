import { JobExecutionLog } from '../../db/models/JobExecutionLog';
import { Notification } from '../../db/models/Notification';
import { PublishingTask } from '../../db/models/PublishingTask';
import { SocialAccount, type SocialPlatform } from '../../db/models/SocialAccount';
import { Video } from '../../db/models/Video';
import { dispatchPublish } from './dispatcher';
import type { PlatformPublisher } from './types';

export interface ExecutePublishResult {
  taskId: string;
  platform: SocialPlatform;
  status: 'published' | 'failed' | 'skipped' | 'pending';
  platformPostId?: string;
  publishedUrl?: string;
  error?: string;
}

export async function executePublishTask(
  taskId: string,
  publishers?: Partial<Record<SocialPlatform, PlatformPublisher>>
): Promise<ExecutePublishResult> {
  const existing = await PublishingTask.findById(taskId);
  if (!existing) {
    throw new Error(`PublishingTask ${taskId} not found`);
  }

  if (existing.status === 'published' || existing.platformPostId) {
    return {
      taskId,
      platform: existing.platform,
      status: 'skipped',
      platformPostId: existing.platformPostId ?? undefined,
      publishedUrl: existing.publishedUrl ?? undefined,
    };
  }

  const isStaleProcessing =
    existing.status === 'processing' &&
    existing.updatedAt instanceof Date &&
    Date.now() - existing.updatedAt.getTime() > 90_000;

  const task = await PublishingTask.findOneAndUpdate(
    {
      _id: taskId,
      status: isStaleProcessing
        ? { $in: ['pending', 'failed', 'scheduled', 'processing'] }
        : { $in: ['pending', 'failed', 'scheduled'] },
      platformPostId: null,
    },
    { $set: { status: 'processing', lastError: null } },
    { new: true }
  );

  if (!task) {
    return {
      taskId,
      platform: existing.platform,
      status: 'skipped',
    };
  }

  const attempt = task.retryCount + 1;

  await JobExecutionLog.create({
    videoId: task.videoId,
    taskId: task._id,
    event: 'started',
    attempt,
    message: `Started ${task.platform} publish (attempt ${attempt})`,
  });

  try {
    const video = await Video.findById(task.videoId);
    if (!video) {
      throw new Error(`Video ${task.videoId.toString()} not found`);
    }
    if (video.storageStatus !== 'stored') {
      throw new Error(`Video is not available in Cloudinary (status=${video.storageStatus})`);
    }

    const account = task.socialAccountId
      ? await SocialAccount.findById(task.socialAccountId)
      : await SocialAccount.findOne({ platform: task.platform, isActive: true });

    const result = await dispatchPublish(
      {
        platform: task.platform,
        mediaType: video.mediaType ?? 'video',
        videoUrl: video.cloudinaryUrl,
        title: task.title,
        description: task.description,
        caption: task.caption,
        tags: task.tags,
        hashtags: task.hashtags,
        instagramTags: task.instagramTags,
        categoryId: task.categoryId,
        privacyStatus: task.privacyStatus,
        thumbnailUrl: task.thumbnailUrl ?? video.thumbnailUrl,
        existingContainerId: task.instagramContainerId,
        account,
      },
      publishers
    );

    if (result.pendingContainerId) {
      task.instagramContainerId = result.pendingContainerId;
      task.status = 'pending';
      task.lastError = null;
      await task.save();
      return {
        taskId,
        platform: task.platform,
        status: 'pending',
      };
    }

    task.status = 'published';
    task.instagramContainerId = null;
    task.platformPostId = result.platformPostId;
    task.publishedUrl = result.publishedUrl;
    task.publishedAt = new Date();
    task.lastError = null;
    await task.save();

    await JobExecutionLog.create({
      videoId: task.videoId,
      taskId: task._id,
      event: 'succeeded',
      attempt,
      message: `Published to ${task.platform}: ${result.publishedUrl}`,
      metadata: {
        platformPostId: result.platformPostId,
        publishedUrl: result.publishedUrl,
      },
    });

    await Notification.create({
      type: 'publish_succeeded',
      title: `Published to ${task.platform}`,
      message: `"${task.title}" is now live on ${task.platform}.`,
      videoId: task.videoId,
      platform: task.platform,
    });

    return {
      taskId,
      platform: task.platform,
      status: 'published',
      platformPostId: result.platformPostId,
      publishedUrl: result.publishedUrl,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorStack = err instanceof Error ? err.stack : undefined;

    task.retryCount = attempt;
    task.lastError = errorMessage;
    task.status = 'failed';
    task.instagramContainerId = null;
    await task.save();

    await JobExecutionLog.create({
      videoId: task.videoId,
      taskId: task._id,
      event: 'failed',
      attempt,
      message: `Failed ${task.platform} publish: ${errorMessage}`,
      errorStack,
    });

    await Notification.create({
      type: 'publish_failed',
      title: `Failed on ${task.platform}`,
      message: `"${task.title}" failed to publish: ${errorMessage}`,
      videoId: task.videoId,
      platform: task.platform,
    });

    return {
      taskId,
      platform: task.platform,
      status: 'failed',
      error: errorMessage,
    };
  }
}

/**
 * Finds and executes any scheduled PublishingTasks whose `scheduledAt` has arrived.
 */
export async function runDueScheduledTasks(limit = 10): Promise<ExecutePublishResult[]> {
  const dueTasks = await PublishingTask.find({
    status: 'scheduled',
    scheduledAt: { $lte: new Date() },
    platformPostId: null,
  })
    .sort({ scheduledAt: 1 })
    .limit(limit)
    .lean();

  if (dueTasks.length === 0) return [];
  return Promise.all(dueTasks.map((t) => executePublishTask(t._id.toString())));
}
