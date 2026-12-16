import mongoose, { Schema, Document, Model } from 'mongoose';

export type VideoStorageStatus = 'stored' | 'deleting' | 'deleted' | 'missing';

export type MediaType = 'video' | 'image';

export interface IVideo extends Document {
  title: string;
  originalFilename?: string;
  mediaType: MediaType;
  cloudinaryAssetId: string;
  cloudinaryUrl: string;
  thumbnailUrl?: string;
  thumbnailAssetId?: string;
  durationSeconds?: number;
  fileSizeBytes?: number;
  storageStatus: VideoStorageStatus;
  cleanupEligible: boolean;
  cleanupScheduledFor: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const VideoSchema = new Schema<IVideo>(
  {
    title: { type: String, required: true, trim: true },
    originalFilename: { type: String, trim: true },
    mediaType: { type: String, enum: ['video', 'image'], default: 'video' },
    cloudinaryAssetId: { type: String, required: true, unique: true, index: true },
    cloudinaryUrl: { type: String, required: true },
    thumbnailUrl: { type: String },
    thumbnailAssetId: { type: String },
    durationSeconds: { type: Number },
    fileSizeBytes: { type: Number },
    storageStatus: {
      type: String,
      enum: ['stored', 'deleting', 'deleted', 'missing'],
      default: 'stored',
      index: true,
    },
    cleanupEligible: { type: Boolean, default: false, index: true },
    cleanupScheduledFor: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Video: Model<IVideo> =
  mongoose.models.Video || mongoose.model<IVideo>('Video', VideoSchema);
