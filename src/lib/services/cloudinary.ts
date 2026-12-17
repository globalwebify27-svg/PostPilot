import { v2 as cloudinary } from 'cloudinary';

function ensureConfigured() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured'
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return { cloudName, apiKey, apiSecret };
}

export interface CloudinaryUploadResult {
  assetId: string;
  url: string;
  durationSeconds?: number;
  fileSizeBytes?: number;
}

const VIDEO_COMPRESSION_TRANSFORMATION = 'c_limit,w_1920,h_1080,q_auto:good,f_mp4';
const IMAGE_COMPRESSION_TRANSFORMATION = 'c_limit,w_1280,h_1350,q_auto:good,f_auto';

export function getCloudinaryUploadSignature(
  folder = 'postpilot/videos',
  resourceType: 'video' | 'image' = 'video',
  aspectRatio?: '16:9' | '9:16' | '4:5'
) {
  const { cloudName, apiKey, apiSecret } = ensureConfigured();
  const timestamp = Math.round(Date.now() / 1000);
  let transformation =
    resourceType === 'image' ? IMAGE_COMPRESSION_TRANSFORMATION : VIDEO_COMPRESSION_TRANSFORMATION;
  if (aspectRatio) {
    const dims =
      aspectRatio === '16:9'
        ? 'w_1280,h_720'
        : aspectRatio === '9:16'
        ? 'w_1080,h_1920'
        : 'w_1080,h_1350';
    transformation =
      resourceType === 'image'
        ? `c_fill,g_auto,${dims},q_auto:good,f_auto`
        : `c_fill,${dims},q_auto:good,f_mp4`;
  }
  if (resourceType === 'video') {
    const signature = cloudinary.utils.api_sign_request(
      { timestamp, folder, eager: transformation, eager_async: 'true' },
      apiSecret
    );
    return {
      cloudName,
      apiKey,
      timestamp,
      folder,
      eager: transformation,
      eagerAsync: true,
      signature,
    };
  }

  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder, transformation },
    apiSecret
  );
  return { cloudName, apiKey, timestamp, folder, transformation, signature };
}

export async function uploadVideoBuffer(
  buffer: Buffer,
  filename: string
): Promise<CloudinaryUploadResult> {
  ensureConfigured();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'video',
        folder: 'postpilot/videos',
        public_id: `${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        transformation: VIDEO_COMPRESSION_TRANSFORMATION,
      },
      (error, result) => {
        if (error || !result) {
          return reject(error ?? new Error('Cloudinary upload failed without error details'));
        }
        resolve({
          assetId: result.public_id,
          url: result.secure_url,
          durationSeconds: typeof result.duration === 'number' ? result.duration : undefined,
          fileSizeBytes: typeof result.bytes === 'number' ? result.bytes : undefined,
        });
      }
    );
    stream.end(buffer);
  });
}

export async function uploadImageBuffer(
  buffer: Buffer,
  filename: string
): Promise<{ assetId: string; url: string }> {
  ensureConfigured();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        folder: 'postpilot/thumbnails',
        public_id: `${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        transformation: IMAGE_COMPRESSION_TRANSFORMATION,
      },
      (error, result) => {
        if (error || !result) {
          return reject(error ?? new Error('Cloudinary thumbnail upload failed'));
        }
        resolve({ assetId: result.public_id, url: result.secure_url });
      }
    );
    stream.end(buffer);
  });
}

export interface CloudinaryDeleteResult {
  status: 'deleted' | 'missing';
  rawResult?: string;
}

export async function deleteCloudinaryVideo(
  assetId: string,
  resourceType: 'video' | 'image' = 'video'
): Promise<CloudinaryDeleteResult> {
  ensureConfigured();

  const response = await cloudinary.uploader.destroy(assetId, {
    resource_type: resourceType,
    invalidate: true,
  });

  const result = response?.result;
  if (result === 'ok') {
    return { status: 'deleted', rawResult: result };
  }
  if (result === 'not found') {
    return { status: 'missing', rawResult: result };
  }

  throw new Error(`Unexpected Cloudinary destroy response for ${assetId}: ${JSON.stringify(response)}`);
}
