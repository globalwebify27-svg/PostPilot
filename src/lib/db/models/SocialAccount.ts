import mongoose, { Schema, Document, Model } from 'mongoose';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';

export interface ISocialAccount extends Document {
  platform: SocialPlatform;
  accountName: string;
  externalAccountId: string;
  /** Reference or encrypted token; falls back to env credentials when omitted. */
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SocialAccountSchema = new Schema<ISocialAccount>(
  {
    platform: {
      type: String,
      enum: ['youtube', 'facebook', 'instagram', 'linkedin', 'twitter'],
      required: true,
      index: true,
    },
    accountName: { type: String, required: true, trim: true },
    externalAccountId: { type: String, required: true, trim: true },
    accessToken: { type: String },
    refreshToken: { type: String },
    tokenExpiresAt: { type: Date },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

SocialAccountSchema.index({ platform: 1, externalAccountId: 1 }, { unique: true });

export const SocialAccount: Model<ISocialAccount> =
  mongoose.models.SocialAccount ||
  mongoose.model<ISocialAccount>('SocialAccount', SocialAccountSchema);
