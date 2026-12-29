import { Router } from 'express';
import { Refund } from '../../models/Refund.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Errors } from '../../utils/errors.js';
import { processRefund } from '../../services/refundService.js';

const router = Router();

router.get(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const refunds = await Refund.find(filter)
      .populate('orderId', 'orderNumber customerSnapshot totalAmount status')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ refunds });
  })
);

router.post(
  '/:id/retry',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await Refund.findById(req.params.id);
    if (!existing) throw Errors.notFound('Refund not found');
    const result = await processRefund(existing._id);
    res.json(result);
  })
);

export default router;
