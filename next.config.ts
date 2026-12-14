import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['mongoose', 'cloudinary', 'googleapis'],
};

export default nextConfig;
