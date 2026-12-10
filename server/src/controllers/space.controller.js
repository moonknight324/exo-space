import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as spaceQueryService from '../services/spaceQuery.service.js';

export const getLaunches = asyncHandler(async (req, res) => {
  const { launches, page, limit, total, cached } = await spaceQueryService.getLaunches(req.query);

  return res.status(200).json(
    new ApiResponse(
      'Upcoming launches fetched successfully',
      { launches },
      { page, limit, total, cached }
    )
  );
});

export const getApod = asyncHandler(async (req, res) => {
  const { apod, cached } = await spaceQueryService.getApod(req.query);

  return res.status(200).json(
    new ApiResponse('APOD fetched successfully', { apod }, { cached })
  );
});

export const getWeather = asyncHandler(async (_req, res) => {
  const { current, history, flares, donkiEvents, cached } =
    await spaceQueryService.getSpaceWeather();

  return res.status(200).json(
    new ApiResponse(
      'Space weather fetched successfully',
      { current, history, flares, donkiEvents },
      { cached }
    )
  );
});

export const getIssPosition = asyncHandler(async (_req, res) => {
  const { iss, cached, stale } = await spaceQueryService.getIssPosition();

  return res.status(200).json(
    new ApiResponse('Live ISS position fetched successfully', { iss }, { cached, stale })
  );
});
