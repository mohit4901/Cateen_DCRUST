import { Router } from 'express';
import { optionalAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { getRecommendations } from '../../services/aiService.js';

const router = Router();

router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const vegOnly = req.query.vegOnly === 'true' || req.user?.vegPreference === 'VEG';
    const budget = req.query.budget ? Number(req.query.budget) : null;
    const result = await getRecommendations({
      userId: req.user?._id || null,
      vegOnly,
      budget: Number.isFinite(budget) && budget > 0 ? budget : null,
    });
    res.json(result);
  })
);

export default router;
