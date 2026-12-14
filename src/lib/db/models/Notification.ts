import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export type NotificationType =
  | 'upload_completed'
  | 'publish_started'
  | 'publish_succeeded'
  | 'publish_failed'
  | 'video_deleted'
  | 'account_connected';

export interface INotification extends Document {
  type: NotificationType;
  title: string;
  message: string;
  videoId?: Types.ObjectId | null;
  platform?: string;
  read: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    type: {
      type: String,
      enum: [
        'upload_completed',
        'publish_started',
        'publish_succeeded',
        'publish_failed',
        'video_deleted',
        'account_connected',
      ],
      required: true,
      index: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', default: null },
    platform: { type: String },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

NotificationSchema.index({ createdAt: -1 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>('Notification', NotificationSchema);
