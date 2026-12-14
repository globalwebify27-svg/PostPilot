import mongoose from 'mongoose';

export interface SystemHealthStatus {
  mongodb: { connected: boolean };
  cloudinary: { configured: boolean };
}

export async function getSystemHealth(): Promise<SystemHealthStatus> {
  const mongoConnected = mongoose.connection.readyState === 1;
  const cloudinaryConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );

  return {
    mongodb: { connected: mongoConnected },
    cloudinary: { configured: cloudinaryConfigured },
  };
}
