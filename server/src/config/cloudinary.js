import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';
import { ApiError } from '../utils/ApiError.js';

export function isCloudinaryConfigured() {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
}

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true
  });
}

/**
 * Generates a short-lived signed Cloudinary direct-upload payload for authenticated users.
 */
export function createSignedUploadSignature({ folder = 'sightings', userId }) {
  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      503,
      'Cloudinary media uploads are not configured on this server',
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const targetFolder = `exospace/${folder}/${userId}`;
  const allowedFormats = 'jpg,jpeg,png,webp';

  const paramsToSign = {
    timestamp,
    folder: targetFolder,
    allowed_formats: allowedFormats
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    env.CLOUDINARY_API_SECRET
  );

  return {
    signature,
    timestamp,
    apiKey: env.CLOUDINARY_API_KEY,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    folder: targetFolder,
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp'],
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`
  };
}
