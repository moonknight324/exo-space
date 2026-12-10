import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as postService from '../services/post.service.js';

export const createPost = asyncHandler(async (req, res) => {
  const result = await postService.createPost(req.user.id, req.body);

  return res.status(201).json(
    new ApiResponse('Post created successfully', result)
  );
});

export const listPosts = asyncHandler(async (req, res) => {
  const { posts, page, limit, total, cached } = await postService.getPosts(req.query);

  return res.status(200).json(
    new ApiResponse('Posts fetched successfully', { posts }, { page, limit, total, cached })
  );
});

export const getPost = asyncHandler(async (req, res) => {
  const post = await postService.getPostById(req.params.id);

  return res.status(200).json(
    new ApiResponse('Post fetched successfully', { post })
  );
});

export const updatePost = asyncHandler(async (req, res) => {
  const post = await postService.updatePost(req.params.id, req.user.id, req.user.role, req.body);

  return res.status(200).json(
    new ApiResponse('Post updated successfully', { post })
  );
});

export const deletePost = asyncHandler(async (req, res) => {
  const result = await postService.deletePost(req.params.id, req.user.id, req.user.role);

  return res.status(200).json(
    new ApiResponse('Post deleted successfully', result)
  );
});

export const toggleUpvote = asyncHandler(async (req, res) => {
  const result = await postService.togglePostUpvote(req.params.id, req.user.id);

  return res.status(200).json(
    new ApiResponse(result.upvoted ? 'Post upvoted' : 'Upvote removed', result)
  );
});

export const createComment = asyncHandler(async (req, res) => {
  const result = await postService.addCommentToPost(req.params.id, req.user.id, req.body);

  return res.status(201).json(
    new ApiResponse('Comment added successfully', result)
  );
});

export const listComments = asyncHandler(async (req, res) => {
  const { comments, total, page, limit } = await postService.getCommentsForPost(
    req.params.id,
    req.query
  );

  return res.status(200).json(
    new ApiResponse('Comments fetched successfully', { comments }, { page, limit, total })
  );
});

export const getNearbySightings = asyncHandler(async (req, res) => {
  const result = await postService.getNearbySightings(req.query);

  return res.status(200).json(
    new ApiResponse('Nearby sky sightings fetched successfully', result, {
      count: result.count,
      radiusKm: result.radiusKm
    })
  );
});
