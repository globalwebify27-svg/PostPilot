import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/session';
import { Notification } from '@/lib/db/models/Notification';
import { PublishingTask } from '@/lib/db/models/PublishingTask';
import { Video } from '@/lib/db/models/Video';
import { connectToDatabase } from '@/lib/db/mongoose';
import { uploadImageBuffer, uploadVideoBuffer } from '@/lib/services/cloudinary';
import { cleanupExpiredVideos } from '@/lib/services/cleanup';
import { executePublishTask, runDueScheduledTasks } from '@/lib/services/publishing/executor';

export const dynamic = 'force-dynamic';

const platformConfigSchema = z.object({
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'twitter']),
  socialAccountId: z.string().optional(),
  title: z.string().min(1),
  description: z.string().default(''),
  caption: z.string().default(''),
  tags: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  instagramTags: z.array(z.string()).default([]),
  categoryId: z.string().default('22'),
  privacyStatus: z.enum(['public', 'private', 'unlisted']).default('public'),
  thumbnailUrl: z.string().optional(),
});

const createVideoSchema = z.object({
  title: z.string().min(1),
  originalFilename: z.string().optional(),
  mediaType: z.enum(['video', 'image']).default('video'),
  cloudinaryAssetId: z.string().min(1),
  cloudinaryUrl: z.string().url(),
  thumbnailUrl: z.string().url().optional(),
  thumbnailAssetId: z.string().optional(),
  durationSeconds: z.number().optional(),
  fileSizeBytes: z.number().optional(),
  deferPublish: z.boolean().optional(),
  scheduledAt: z.string().optional(),
  platforms: z.array(platformConfigSchema).min(1),
});

export const maxDuration = 60;

let lastCleanupAt = 0;
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();

    // Auto-recover tasks stuck in 'processing' for > 90s (e.g. serverless timeout)
    const staleCutoff = new Date(Date.now() - 90_000);
    await PublishingTask.updateMany(
      { status: 'processing', updatedAt: { $lt: staleCutoff } },
      {
        $set: {
          status: 'failed',
          lastError: 'Timed out while processing — click Retry',
        },
      }
    );

    // Auto-delete Cloudinary media older than 3 days (throttled to every 10 min)
    if (Date.now() - lastCleanupAt > CLEANUP_INTERVAL_MS) {
      lastCleanupAt = Date.now();
      await cleanupExpiredVideos(3, 5).catch(() => {});
    }

    // Publish any due scheduled tasks when dashboard checks in
    await runDueScheduledTasks(5).catch(() => {});

    const [videos, tasks] = await Promise.all([
      Video.find().sort({ createdAt: -1 }).lean(),
      PublishingTask.find().sort({ createdAt: -1 }).lean(),
    ]);

    return NextResponse.json({ videos, tasks });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load videos' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    await connectToDatabase();

    const contentType = req.headers.get('content-type') ?? '';
    let payload: z.infer<typeof createVideoSchema>;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      const thumbnail = formData.get('thumbnail');
      const title = String(formData.get('title') ?? '');
      const platformsRaw = String(formData.get('platforms') ?? '[]');

      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'Video file is required' }, { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const uploaded = await uploadVideoBuffer(buffer, file.name);

      let thumbUploaded: { assetId: string; url: string } | undefined;
      if (thumbnail instanceof File && thumbnail.size > 0) {
        const thumbBuf = Buffer.from(await thumbnail.arrayBuffer());
        thumbUploaded = await uploadImageBuffer(thumbBuf, thumbnail.name);
      }

      payload = createVideoSchema.parse({
        title: title || file.name,
        originalFilename: file.name,
        cloudinaryAssetId: uploaded.assetId,
        cloudinaryUrl: uploaded.url,
        thumbnailUrl: thumbUploaded?.url,
        thumbnailAssetId: thumbUploaded?.assetId,
        durationSeconds: uploaded.durationSeconds,
        fileSizeBytes: uploaded.fileSizeBytes,
        platforms: JSON.parse(platformsRaw),
      });
    } else {
      const body = await req.json();
      payload = createVideoSchema.parse(body);
    }

    const video = await Video.create({
      title: payload.title,
      originalFilename: payload.originalFilename,
      mediaType: payload.mediaType,
      cloudinaryAssetId: payload.cloudinaryAssetId,
      cloudinaryUrl: payload.cloudinaryUrl,
      thumbnailUrl: payload.thumbnailUrl,
      thumbnailAssetId: payload.thumbnailAssetId,
      durationSeconds: payload.durationSeconds,
      fileSizeBytes: payload.fileSizeBytes,
      storageStatus: 'stored',
    });

    await Notification.create({
      type: 'upload_completed',
      title: 'Video Uploaded',
      message: `"${video.title}" was uploaded to Cloudinary.`,
      videoId: video._id,
    });

    const parsedSchedule = payload.scheduledAt ? new Date(payload.scheduledAt) : null;
    const isScheduledForFuture =
      parsedSchedule !== null &&
      !Number.isNaN(parsedSchedule.getTime()) &&
      parsedSchedule.getTime() > Date.now() + 30_000;

    const createdTasks = await Promise.all(
      payload.platforms.map((cfg) => {
        const idempotencyKey = `${video._id.toString()}:${cfg.platform}`;
        return PublishingTask.create({
          videoId: video._id,
          socialAccountId: cfg.socialAccountId || undefined,
          platform: cfg.platform,
          title: cfg.title,
          description: cfg.description,
          caption: cfg.caption,
          tags: cfg.tags,
          hashtags: cfg.hashtags,
          instagramTags: cfg.instagramTags,
          categoryId: cfg.categoryId,
          privacyStatus: cfg.privacyStatus,
          thumbnailUrl: cfg.thumbnailUrl || video.thumbnailUrl,
          scheduledAt: isScheduledForFuture && parsedSchedule ? parsedSchedule : new Date(),
          status: isScheduledForFuture ? 'scheduled' : 'pending',
          idempotencyKey,
        });
      })
    );

    if (isScheduledForFuture) {
      return NextResponse.json(
        { video, tasks: createdTasks, results: [], scheduled: true },
        { status: 201 }
      );
    }

    if (payload.deferPublish) {
      return NextResponse.json({ video, tasks: createdTasks, results: [] }, { status: 201 });
    }

    const results = await Promise.all(
      createdTasks.map((task) => executePublishTask(task._id.toString()))
    );

    const updatedTasks = await PublishingTask.find({ videoId: video._id }).lean();
    return NextResponse.json({ video, tasks: updatedTasks, results }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request payload', details: err.errors },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to publish video' },
      { status: 500 }
    );
  }
}
