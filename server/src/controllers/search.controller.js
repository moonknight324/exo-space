import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { unifiedSearch } from '../services/search.service.js';

export const search = asyncHandler(async (req, res) => {
  const { query, launches, news, posts, totalCount, cached } = await unifiedSearch(req.query);

  return res.status(200).json(
    new ApiResponse(
      'Search completed successfully',
      { query, launches, news, posts },
      { totalCount, cached }
    )
  );
});
