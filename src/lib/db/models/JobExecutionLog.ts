import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export type JobExecutionEvent =
  | 'started'
  | 'succeeded'
  | 'retried'
  | 'failed'
  | 'manual_delete';

export interface IJobExecutionLog extends Document {
  videoId: Types.ObjectId;
  taskId: Types.ObjectId | null;
  event: JobExecutionEvent;
  attempt: number;
  message: string;
  errorStack?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const JobExecutionLogSchema = new Schema<IJobExecutionLog>(
  {
    videoId: { type: Schema.Types.ObjectId, ref: 'Video', required: true, index: true },
    taskId: { type: Schema.Types.ObjectId, ref: 'PublishingTask', default: null, index: true },
    event: {
      type: String,
      enum: ['started', 'succeeded', 'retried', 'failed', 'manual_delete'],
      required: true,
      index: true,
    },
    attempt: { type: Number, default: 1 },
    message: { type: String, required: true },
    errorStack: { type: String },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

JobExecutionLogSchema.index({ createdAt: -1 });

export const JobExecutionLog: Model<IJobExecutionLog> =
  mongoose.models.JobExecutionLog ||
  mongoose.model<IJobExecutionLog>('JobExecutionLog', JobExecutionLogSchema);
