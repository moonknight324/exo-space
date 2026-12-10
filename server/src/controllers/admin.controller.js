import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { triggerSyncBySource } from '../services/spaceSync.service.js';
import * as adminService from '../services/admin.service.js';

export const triggerSync = asyncHandler(async (req, res) => {
  const result = await triggerSyncBySource(req.params.source, 'admin_manual');

  return res.status(200).json(
    new ApiResponse(`Manual sync completed (${result.status})`, result)
  );
});

export const hidePost = asyncHandler(async (req, res) => {
  const post = await adminService.moderatePostVisibility(req.params.id, req.user.id, req.body);

  return res.status(200).json(
    new ApiResponse(post.isHidden ? 'Post hidden by moderator' : 'Post restored', { post })
  );
});

export const banUser = asyncHandler(async (req, res) => {
  const user = await adminService.setUserBanStatus(req.params.id, req.user, req.body);

  return res.status(200).json(
    new ApiResponse(user.isBanned ? 'User banned successfully' : 'User unbanned successfully', {
      user
    })
  );
});

export const listSyncLogs = asyncHandler(async (req, res) => {
  const { logs, page, limit, total } = await adminService.getSyncLogs(req.query);

  return res.status(200).json(
    new ApiResponse('Sync logs fetched successfully', { logs }, { page, limit, total })
  );
});
