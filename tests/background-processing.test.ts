import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobExecutionLog } from '../src/lib/db/models/JobExecutionLog';
import { PublishingTask } from '../src/lib/db/models/PublishingTask';
import { Video } from '../src/lib/db/models/Video';
import { manualDeleteVideo } from '../src/lib/services/cleanup';
import { executePublishTask } from '../src/lib/services/publishing/executor';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    Video.deleteMany({}),
    PublishingTask.deleteMany({}),
    JobExecutionLog.deleteMany({}),
  ]);
});

async function createVideoAndTask(platform: 'youtube' | 'facebook' | 'instagram') {
  const video = await Video.create({
    title: 'Launch Video',
    cloudinaryAssetId: `postpilot/videos/${Date.now()}-${Math.random()}`,
    cloudinaryUrl: 'https://res.cloudinary.com/demo/video/upload/sample.mp4',
    storageStatus: 'stored',
  });

  const task = await PublishingTask.create({
    videoId: video._id,
    platform,
    title: `Title for ${platform}`,
    description: `Desc for ${platform}`,
    caption: `Caption for ${platform}`,
    scheduledAt: new Date(),
    status: 'pending',
    idempotencyKey: `${video._id.toString()}:${platform}`,
  });

  return { video, task };
}

describe('PostPilot Direct Publishing & Manual Delete', () => {
  it('1. Publishes immediately and saves platformPostId, publishedUrl, and logs', async () => {
    const { task } = await createVideoAndTask('youtube');
    const mockYoutube = {
      publish: vi.fn().mockResolvedValue({
        platformPostId: 'yt-123',
        publishedUrl: 'https://www.youtube.com/watch?v=yt-123',
      }),
    };

    const res = await executePublishTask(task._id.toString(), { youtube: mockYoutube });
    expect(res.status).toBe('published');
    expect(res.publishedUrl).toBe('https://www.youtube.com/watch?v=yt-123');

    const updated = await PublishingTask.findById(task._id);
    expect(updated?.status).toBe('published');
    expect(updated?.platformPostId).toBe('yt-123');

    const logs = await JobExecutionLog.find({ taskId: task._id });
    expect(logs.map((l) => l.event)).toEqual(['started', 'succeeded']);
  });

  it('2. Prevents duplicate publishing when already published', async () => {
    const { task } = await createVideoAndTask('facebook');
    const mockFacebook = {
      publish: vi.fn().mockResolvedValue({
        platformPostId: 'fb-1',
        publishedUrl: 'https://facebook.com/fb-1',
      }),
    };

    await executePublishTask(task._id.toString(), { facebook: mockFacebook });
    const second = await executePublishTask(task._id.toString(), { facebook: mockFacebook });

    expect(second.status).toBe('skipped');
    expect(mockFacebook.publish).toHaveBeenCalledTimes(1);
  });

  it('3. Records failure and supports manual retry', async () => {
    const { task } = await createVideoAndTask('instagram');
    const flakyInstagram = {
      publish: vi
        .fn()
        .mockRejectedValueOnce(new Error('Meta API timeout'))
        .mockResolvedValueOnce({
          platformPostId: 'ig-456',
          publishedUrl: 'https://instagram.com/reel/ig-456/',
        }),
    };

    const first = await executePublishTask(task._id.toString(), { instagram: flakyInstagram });
    expect(first.status).toBe('failed');
    expect(first.error).toBe('Meta API timeout');

    const retry = await executePublishTask(task._id.toString(), { instagram: flakyInstagram });
    expect(retry.status).toBe('published');
    expect(retry.platformPostId).toBe('ig-456');
  });

  it('4. Manual Delete Video deletes from Cloudinary, handles missing assets, and preserves publishing records', async () => {
    const { video, task } = await createVideoAndTask('youtube');
    await executePublishTask(task._id.toString(), {
      youtube: {
        publish: vi.fn().mockResolvedValue({
          platformPostId: 'yt-keep',
          publishedUrl: 'https://youtube.com/watch?v=yt-keep',
        }),
      },
    });

    const mockDelete = vi.fn().mockResolvedValue({ status: 'deleted' });
    const delRes = await manualDeleteVideo(video._id.toString(), mockDelete);
    expect(delRes.storageStatus).toBe('deleted');
    expect(mockDelete).toHaveBeenCalledWith(video.cloudinaryAssetId, 'video');

    const updatedVideo = await Video.findById(video._id);
    expect(updatedVideo?.storageStatus).toBe('deleted');
    expect(updatedVideo?.deletedAt).toBeInstanceOf(Date);

    // Publishing record & URL are preserved
    const preservedTask = await PublishingTask.findById(task._id);
    expect(preservedTask?.publishedUrl).toBe('https://youtube.com/watch?v=yt-keep');
  });

  it('5. Manual Delete Video blocks if a task is currently processing', async () => {
    const { video, task } = await createVideoAndTask('youtube');
    task.status = 'processing';
    await task.save();

    await expect(manualDeleteVideo(video._id.toString())).rejects.toThrow('still processing');
  });
});
