import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import type { SocialPlatform } from './SocialAccount';

export type PublishingTaskStatus =
  | 'pending'
  | 'scheduled'
  | 'processing'
  | 'published'
  | 'failed'
  | 'cancelled';

export type YouTubePrivacyStatus = 'public' | 'private' | 'unlisted';

export interface IPublishingTask extends Document {
  videoId: Types.ObjectId;
  socialAccountId?: Types.ObjectId;
  platform: SocialPlatform;
  title: string;
  description: string;
  caption: string;
  tags: string[];
  hashtags: string[];
  instagramTags?: string[];
  categoryId: string;
  privacyStatus: YouTubePrivacyStatus;
  thumbnailUrl?: string;
  scheduledAt: Date;
  status: PublishingTaskStatus;
  idempotencyKey: string;
  retryCount: number;
  maxRetries: number;
  lastError: string | null;
  platformPostId: string | null;
  publishedUrl: string | null;
  publishedAt: Date | null;
  instagramContainerId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const PublishingTaskSchema = new Schema<IPublishingTask>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    socialAccountId: { type: Schema.Types.ObjectId, ref: 'SocialAccount' },
    platform: {
      type: String,
      enum: ['youtube', 'facebook', 'instagram', 'linkedin', 'twitter'],
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    caption: { type: String, default: '' },
    tags: { type: [String], default: [] },
    hashtags: { type: [String], default: [] },
    instagramTags: { type: [String], default: [] },
    categoryId: { type: String, default: '22' }, // YouTube People & Blogs default
    privacyStatus: {
      type: String,
      enum: ['public', 'private', 'unlisted'],
      default: 'public',
    },
    thumbnailUrl: { type: String },
    scheduledAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'scheduled', 'processing', 'published', 'failed', 'cancelled'],
      default: 'pending',
      index: true,
    },
    idempotencyKey: { type: String, required: true, unique: true },
    retryCount: { type: Number, default: 0 },
    maxRetries: { type: Number, default: 5 },
    lastError: { type: String, default: null },
    platformPostId: { type: String, default: null },
    publishedUrl: { type: String, default: null },
    publishedAt: { type: Date, default: null },
    instagramContainerId: { type: String, default: null },
  },
  { timestamps: true }
);

PublishingTaskSchema.index({ videoId: 1, status: 1 });

export const PublishingTask: Model<IPublishingTask> =
  mongoose.models.PublishingTask ||
  mongoose.model<IPublishingTask>('PublishingTask', PublishingTaskSchema);
