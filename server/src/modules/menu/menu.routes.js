import { Router } from 'express';
import { z } from 'zod';
import { MenuItem } from '../../models/MenuItem.js';
import { Category } from '../../models/Category.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { imageUpload, verifyImageMagicBytes } from '../../middleware/upload.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AVAILABILITY } from '../../utils/constants.js';
import { Errors } from '../../utils/errors.js';
import { setItemAvailability } from '../../services/availabilityService.js';
import { getCanteenStatusInfo } from '../../services/settingsService.js';
import { logAudit } from '../../services/auditService.js';

const router = Router();

const createItemSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(''),
  imageUrl: z.string().trim().max(500).optional().default(''),
  category: z.string().min(1),
  price: z.coerce.number().min(1).max(10000),
  isVeg: z.boolean().default(true),
  prepTimeMinutes: z.coerce.number().int().min(1).max(120).default(15),
  isFeatured: z.boolean().optional().default(false),
  isPopular: z.boolean().optional().default(false),
  tags: z.array(z.string().trim().max(25)).max(8).optional().default([]),
});

// Note: updateItemSchema intentionally EXCLUDES `availability` so editing prices/details
// never accidentally reopens a SOLD_OUT item!
const updateItemSchema = createItemSchema.partial();

const availabilitySchema = z.object({
  availability: z.enum([AVAILABILITY.AVAILABLE, AVAILABILITY.SOLD_OUT, AVAILABILITY.PAUSED]),
});

// Public live menu endpoint — never aggressively cached so availability stays fresh
router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store, must-revalidate');

    const { search, category, veg, sort = 'popular', includeArchived } = req.query;
    const filter = {};
    if (includeArchived !== 'true') {
      filter.isArchived = false;
    }

    if (category && category !== 'all') {
      if (/^[0-9a-fA-F]{24}$/.test(String(category))) {
        filter.category = category;
      } else {
        const cat = await Category.findOne({ slug: String(category).toLowerCase() }).select('_id');
        if (cat) filter.category = cat._id;
        else return res.json({ items: [], categories: [], canteenStatus: (await getCanteenStatusInfo()).status });
      }
    }

    if (veg === 'true') filter.isVeg = true;
    if (veg === 'false') filter.isVeg = false;

    if (search && String(search).trim()) {
      const safe = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } },
        { tags: { $regex: safe, $options: 'i' } },
      ];
    }

    let sortSpec = { isPopular: -1, orderCount: -1, name: 1 };
    if (sort === 'price_asc') sortSpec = { price: 1, name: 1 };
    else if (sort === 'price_desc') sortSpec = { price: -1, name: 1 };
    else if (sort === 'newest') sortSpec = { createdAt: -1 };
    else if (sort === 'name') sortSpec = { name: 1 };

    const [items, categories, { status: canteenStatus }] = await Promise.all([
      MenuItem.find(filter)
        .populate('category', 'name slug sortOrder')
        .sort(sortSpec)
        .lean(),
      Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
      getCanteenStatusInfo(),
    ]);

    res.json({ items, categories, canteenStatus, syncedAt: new Date().toISOString() });
  })
);

// Lightweight availability snapshot for quick reconnect reconciliation
router.get(
  '/availability',
  asyncHandler(async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const [items, { status: canteenStatus }] = await Promise.all([
      MenuItem.find({ isArchived: false })
        .select('name availability availabilityVersion availabilityUpdatedAt price category')
        .populate('category', 'name slug')
        .sort({ name: 1 })
        .lean(),
      getCanteenStatusInfo(),
    ]);
    res.json({ items, canteenStatus, syncedAt: new Date().toISOString() });
  })
);

// Quick Controls lightweight endpoint for admin mobile screen
router.get(
  '/quick-controls',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const [items, { status: canteenStatus }] = await Promise.all([
      MenuItem.find({ isArchived: false })
        .select('name category price isVeg availability availabilityVersion availabilityUpdatedAt')
        .populate('category', 'name slug sortOrder')
        .sort({ availability: 1, name: 1 })
        .lean(),
      getCanteenStatusInfo(),
    ]);
    res.json({ items, canteenStatus });
  })
);

router.post(
  '/upload-image',
  authenticate,
  requireAdmin,
  imageUpload.single('image'),
  verifyImageMagicBytes,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw Errors.badRequest('Please select an image file');
    }
    res.status(201).json({
      imageUrl: `/uploads/${req.file.filename}`,
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await MenuItem.findOne({ _id: req.params.id, isArchived: false })
      .populate('category', 'name slug')
      .lean();
    if (!item) throw Errors.notFound('Menu item not found');
    res.json({ item });
  })
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  validate(createItemSchema),
  asyncHandler(async (req, res) => {
    const cat = await Category.findById(req.body.category);
    if (!cat) throw Errors.badRequest('Selected category does not exist');

    const item = await MenuItem.create({
      ...req.body,
      availability: AVAILABILITY.AVAILABLE,
      availabilityVersion: 1,
      availabilityUpdatedAt: new Date(),
      availabilityUpdatedBy: req.user._id,
    });
    const populated = await item.populate('category', 'name slug');

    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'MENU_ITEM_CREATED',
      resourceType: 'MenuItem',
      resourceId: item._id,
      details: { name: item.name, price: item.price },
      ip: req.ip,
    });

    res.status(201).json({ item: populated });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireAdmin,
  validate(updateItemSchema),
  asyncHandler(async (req, res) => {
    if (req.body.category) {
      const cat = await Category.findById(req.body.category);
      if (!cat) throw Errors.badRequest('Selected category does not exist');
    }

    const item = await MenuItem.findOneAndUpdate(
      { _id: req.params.id, isArchived: false },
      { $set: req.body },
      { new: true, runValidators: true }
    ).populate('category', 'name slug');

    if (!item) throw Errors.notFound('Menu item not found');

    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'MENU_ITEM_UPDATED',
      resourceType: 'MenuItem',
      resourceId: item._id,
      details: req.body,
      ip: req.ip,
    });

    res.json({ item });
  })
);

// Dedicated manual availability endpoint (AVAILABLE / SOLD_OUT / PAUSED)
router.patch(
  '/:id/availability',
  authenticate,
  requireAdmin,
  validate(availabilitySchema),
  asyncHandler(async (req, res) => {
    const item = await setItemAvailability({
      itemId: req.params.id,
      availability: req.body.availability,
      adminId: req.user._id,
      ip: req.ip,
    });
    res.json({ item });
  })
);

// Soft-delete / archive so historical orders remain valid
router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const item = await MenuItem.findOneAndUpdate(
      { _id: req.params.id, isArchived: false },
      {
        $set: {
          isArchived: true,
          availability: AVAILABILITY.PAUSED,
          availabilityUpdatedAt: new Date(),
          availabilityUpdatedBy: req.user._id,
        },
        $inc: { availabilityVersion: 1 },
      },
      { new: true }
    );
    if (!item) throw Errors.notFound('Menu item not found');

    await logAudit({
      actorId: req.user._id,
      actorRole: 'ADMIN',
      action: 'MENU_ITEM_ARCHIVED',
      resourceType: 'MenuItem',
      resourceId: item._id,
      details: { name: item.name },
      ip: req.ip,
    });

    res.json({ ok: true, itemId: item._id });
  })
);

export default router;
