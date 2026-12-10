import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createSignedUploadSignature } from '../config/cloudinary.js';

export const createUploadSignature = asyncHandler(async (req, res) => {
  const payload = createSignedUploadSignature({
    folder: req.body?.folder || 'sightings',
    userId: req.user.id
  });

  return res.status(200).json(
    new ApiResponse('Signed upload parameters generated successfully', payload)
  );
});
