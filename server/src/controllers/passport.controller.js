import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as passportService from '../services/passport.service.js';

export const getMyPassport = asyncHandler(async (req, res) => {
  const profile = await passportService.getPassportProfile(req.user.id);

  return res.status(200).json(
    new ApiResponse('Space Passport fetched successfully', profile)
  );
});

export const dailyCheckIn = asyncHandler(async (req, res) => {
  const result = await passportService.recordDailyCheckIn(req.user.id);

  return res.status(200).json(
    new ApiResponse(
      result.alreadyCheckedIn ? 'Already checked in today' : 'Daily check-in recorded',
      result
    )
  );
});
