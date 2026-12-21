import { JobExecutionLog } from '../db/models/JobExecutionLog';
import { Notification } from '../db/models/Notification';
import { PublishingTask } from '../db/models/PublishingTask';
import { Video } from '../db/models/Video';
import { deleteCloudinaryVideo } from './cloudinary';

export async function manualDeleteVideo(
  videoId: string,
  deleteFromCloud: (
    assetId: string,
    resourceType?: 'video' | 'image'
  ) => Promise<{ status: 'deleted' | 'missing' }> = deleteCloudinaryVideo
): Promise<{ storageStatus: 'deleted' | 'missing' }> {
  const video = await Video.findById(videoId);
  if (!video) {
    throw new Error(`Video ${videoId} not found`);
  }

  const processingTasks = await PublishingTask.find({
    videoId,
    status: 'processing',
  });
  if (processingTasks.length > 0) {
    throw new Error(
      `Cannot delete video while ${processingTasks.length} publishing task(s) are still processing`
    );
  }

  let finalStatus: 'deleted' | 'missing' = 'deleted';
  if (video.storageStatus === 'stored' || video.storageStatus === 'deleting') {
    const cloudResult = await deleteFromCloud(
      video.cloudinaryAssetId,
      video.mediaType === 'image' ? 'image' : 'video'
    );
    finalStatus = cloudResult.status;
    if (video.thumbnailAssetId) {
      await deleteFromCloud(video.thumbnailAssetId, 'image').catch(() => {});
    }
  } else if (video.storageStatus === 'missing') {
    finalStatus = 'missing';
  }

  video.storageStatus = finalStatus;
  video.deletedAt = new Date();
  video.cleanupEligible = false;
  await video.save();

  await JobExecutionLog.create({
    videoId: video._id,
    taskId: null,
    event: 'manual_delete',
    attempt: 1,
    message: `Deleted video from Cloudinary (result: ${finalStatus}). Publishing records preserved.`,
  });

  await Notification.create({
    type: 'video_deleted',
    title: 'Video Deleted from Cloudinary',
    message: `"${video.title}" was deleted from Cloudinary (${finalStatus}). Publishing history preserved.`,
    videoId: video._id,
  });

  return { storageStatus: finalStatus };
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Automatically deletes stored videos/images from Cloudinary older than `retentionDays` (default 3 days)
 * while preserving all publishing history and post URLs in MongoDB.
 */
export async function cleanupExpiredVideos(
  retentionDays = 3,
  limit = 10,
  deleteFromCloud: (
    assetId: string,
    resourceType?: 'video' | 'image'
  ) => Promise<{ status: 'deleted' | 'missing' }> = deleteCloudinaryVideo
): Promise<{ checked: number; deleted: number }> {
  const cutoff = new Date(Date.now() - retentionDays * (THREE_DAYS_MS / 3));
  const expired = await Video.find({
    storageStatus: 'stored',
    createdAt: { $lt: cutoff },
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();

  let deleted = 0;
  for (const v of expired) {
    try {
      await manualDeleteVideo(v._id.toString(), deleteFromCloud);
      deleted++;
    } catch {
      // Skip if still processing or transient error; next run will retry
    }
  }

  return { checked: expired.length, deleted };
}
