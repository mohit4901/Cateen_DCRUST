import { Router } from 'express';
import { z } from 'zod';
import { Category } from '../../models/Category.js';
import { MenuItem } from '../../models/MenuItem.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Errors } from '../../utils/errors.js';
import { logAudit } from '../../services/auditService.js';

const router = Router();

const slugify = (name) =>
  String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const categorySchema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(200).optional().default(''),
  icon: z.string().trim().max(40).optional().default('utensils'),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const categories = await Category.find({ isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .lean();
    res.json({ categories });
  })
);

router.get(
  '/all',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const categories = await Category.find().sort({ sortOrder: 1, name: 1 }).lean();
    res.json({ categories });
  })
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  validate(categorySchema),
  asyncHandler(async (req, res) => {
    const slug = slugify(req.body.name);
    const category = await Category.create({ ...req.body, slug });
    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'CATEGORY_CREATED',
      resourceType: 'Category',
      resourceId: category._id,
      details: { name: category.name },
      ip: req.ip,
    });
    res.status(201).json({ category });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validate(categorySchema.partial()),
  asyncHandler(async (req, res) => {
    const updates = { ...req.body };
    if (updates.name) updates.slug = slugify(updates.name);

    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!category) throw Errors.notFound('Category not found');

    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'CATEGORY_UPDATED',
      resourceType: 'Category',
      resourceId: category._id,
      details: updates,
      ip: req.ip,
    });
    res.json({ category });
  })
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const count = await MenuItem.countDocuments({ category: req.params.id, isArchived: false });
    if (count > 0) {
      throw Errors.conflict(
        `Cannot delete category with ${count} active menu item(s). Move or archive them first.`
      );
    }
    const deleted = await Category.findByIdAndDelete(req.params.id);
    if (!deleted) throw Errors.notFound('Category not found');
    res.json({ ok: true });
  })
);

export default router;
