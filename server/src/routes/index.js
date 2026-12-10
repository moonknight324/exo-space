import { Router } from 'express';
import { ApiResponse } from '../utils/ApiResponse.js';
import authRoutes from './auth.routes.js';
import spaceRoutes from './space.routes.js';
import postRoutes from './post.routes.js';
import sightingRoutes from './sighting.routes.js';
import searchRoutes from './search.routes.js';
import passportRoutes from './passport.routes.js';
import moderationRoutes from './moderation.routes.js';
import adminRoutes from './admin.routes.js';
import uploadRoutes from './upload.routes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json(
    new ApiResponse('Exo Space API is operational', {
      status: 'ok',
      timestamp: new Date().toISOString()
    })
  );
});

router.use('/auth', authRoutes);
router.use('/space', spaceRoutes);
router.use('/posts', postRoutes);
router.use('/sightings', sightingRoutes);
router.use('/search', searchRoutes);
router.use('/passport', passportRoutes);
router.use('/moderation', moderationRoutes);
router.use('/admin', adminRoutes);
router.use('/uploads', uploadRoutes);

export default router;
