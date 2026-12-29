import { Router } from 'express';
import { z } from 'zod';
import { MenuItem, Order, Payment, Refund } from '../../models/index.js';
import { authenticate, requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { checkoutLimiter } from '../../middleware/rateLimit.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AVAILABILITY, ORDER_STATUS, PAYMENT_STATUS, ROLES } from '../../utils/constants.js';
import { Errors } from '../../utils/errors.js';
import { env } from '../../config/env.js';
import { getRazorpayClient } from '../../config/razorpay.js';
import { getCanteenStatusInfo } from '../../services/settingsService.js';
import { transitionOrderStatus, updateOrderEta } from '../../services/orderTransitionService.js';
import { buildCursorQuery, encodeCursor } from '../../utils/pagination.js';

const router = Router();

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid item ID'),
        quantity: z.coerce.number().int().min(1).max(20),
      })
    )
    .min(1, 'Cart cannot be empty')
    .max(30),
  customer: z.object({
    fullName: z.string().trim().min(2).max(80),
    hostelName: z.string().trim().min(2).max(80),
    roomNumber: z.string().trim().min(1).max(30),
  }),
  notes: z.string().trim().max(250).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

const acceptSchema = z.object({
  estimatedPrepMinutes: z.coerce.number().int().min(1).max(180).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(2, 'Please provide a rejection reason').max(250),
});

const etaSchema = z.object({
  estimatedPrepMinutes: z.coerce.number().int().min(1).max(180),
});

/**
 * Student checkout:
 * 1. Enforces Night Canteen operating hours (6:30 PM – 2:00 AM IST, pause, holidays) on backend.
 * 2. Re-fetches all menu items from MongoDB and rejects if ANY item is unavailable.
 * 3. Calculates prices, fees, and totals strictly server-side (never trusts client amounts).
 * 4. Creates a PAYMENT_PENDING order + Payment doc + real Razorpay order.
 * 5. Handles duplicate clicks safely via idempotencyKey.
 */
/**
 * Validate and return an existing order matched by (userId, idempotencyKey).
 * Revalidates expiry, live menu availability, and current prices before allowing payment reuse.
 */
async function resolveExistingIdempotentOrder(existing, res) {
  if (existing.status !== ORDER_STATUS.PAYMENT_PENDING) {
    return res.status(200).json({
      order: existing,
      alreadyPaid: existing.status !== ORDER_STATUS.CANCELLED,
      reused: true,
    });
  }

  // Wait briefly if the winning concurrent request hasn't saved razorpayOrderId yet
  let order = existing;
  if (!order.razorpayOrderId) {
    for (let i = 0; i < 6; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      const refreshed = await Order.findById(order._id);
      if (!refreshed) break;
      order = refreshed;
      if (order.razorpayOrderId || order.status !== ORDER_STATUS.PAYMENT_PENDING) break;
    }
    if (order.status !== ORDER_STATUS.PAYMENT_PENDING) {
      return res.status(200).json({ order, alreadyPaid: order.status !== ORDER_STATUS.CANCELLED, reused: true });
    }
    if (!order.razorpayOrderId) {
      throw Errors.conflict('Checkout is currently being prepared. Please retry in a moment.', 'CHECKOUT_IN_PROGRESS');
    }
  }

  // Revalidate checkout expiry
  if (order.checkoutExpiresAt && order.checkoutExpiresAt < new Date()) {
    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.PAYMENT_PENDING },
      { $set: { status: ORDER_STATUS.CANCELLED, paymentStatus: PAYMENT_STATUS.FAILED, cancelledAt: new Date() } }
    );
    throw Errors.conflict('Your previous checkout session expired. Please submit checkout again.', 'CHECKOUT_EXPIRED');
  }

  // Revalidate live menu availability & current prices
  const ids = order.items.map((i) => i.menuItemId);
  const liveItems = await MenuItem.find({ _id: { $in: ids }, isArchived: false }).lean();
  const liveMap = new Map(liveItems.map((it) => [String(it._id), it]));

  const unavailableItems = [];
  let priceChanged = false;
  for (const line of order.items) {
    const live = liveMap.get(String(line.menuItemId));
    if (!live || live.availability !== AVAILABILITY.AVAILABLE) {
      unavailableItems.push({ menuItemId: String(line.menuItemId), name: line.name, reason: live?.availability || 'NOT_FOUND' });
    } else if (Number(live.price) !== Number(line.unitPrice)) {
      priceChanged = true;
    }
  }

  if (unavailableItems.length > 0) {
    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.PAYMENT_PENDING },
      { $set: { status: ORDER_STATUS.CANCELLED, paymentStatus: PAYMENT_STATUS.FAILED, cancelledAt: new Date() } }
    );
    throw Errors.conflict(
      `Some items are no longer available: ${unavailableItems.map((i) => i.name).join(', ')}`,
      'ITEMS_UNAVAILABLE',
      { unavailableItems }
    );
  }
  if (priceChanged) {
    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.PAYMENT_PENDING },
      { $set: { status: ORDER_STATUS.CANCELLED, paymentStatus: PAYMENT_STATUS.FAILED, cancelledAt: new Date() } }
    );
    throw Errors.conflict('Menu prices updated since your last attempt. Please review your cart and retry.', 'PRICE_CHANGED');
  }

  return res.status(200).json({
    order,
    razorpay: {
      keyId: env.RAZORPAY_KEY_ID,
      orderId: order.razorpayOrderId,
      amountPaise: order.amountPaise,
      currency: order.currency,
    },
    reused: true,
  });
}

router.post(
  '/checkout',
  authenticate,
  checkoutLimiter,
  validate(checkoutSchema),
  asyncHandler(async (req, res) => {
    const { items: cartItems, customer, notes, idempotencyKey } = req.body;

    // Duplicate click / retry protection
    if (idempotencyKey) {
      const existing = await Order.findOne({
        userId: req.user._id,
        idempotencyKey,
      });
      if (existing) {
        return resolveExistingIdempotentOrder(existing, res);
      }
    }

    // 1. Authoritative operating hours & pause check
    const { settings, status: canteenStatus } = await getCanteenStatusInfo();
    if (!canteenStatus.acceptingOrders) {
      throw Errors.conflict(
        canteenStatus.reason || 'Night Canteen is currently closed.',
        'CANTEEN_CLOSED',
        { canteenStatus }
      );
    }

    // Active order capacity guard
    const activeCount = await Order.countDocuments({
      serviceDate: canteenStatus.serviceDate,
      status: {
        $in: [
          ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
          ORDER_STATUS.ACCEPTED,
          ORDER_STATUS.PREPARING,
        ],
      },
    });
    if (activeCount >= settings.maxActiveOrders) {
      throw Errors.conflict(
        'Kitchen is currently at peak capacity. Please try again in a few minutes.',
        'CAPACITY_REACHED'
      );
    }

    // 2. Deduplicate line items & validate ALL items against live MongoDB
    const qtyById = new Map();
    for (const entry of cartItems) {
      qtyById.set(entry.menuItemId, (qtyById.get(entry.menuItemId) || 0) + entry.quantity);
    }
    const requestedIds = Array.from(qtyById.keys());
    const dbItems = await MenuItem.find({
      _id: { $in: requestedIds },
      isArchived: false,
    }).lean();

    const dbMap = new Map(dbItems.map((it) => [String(it._id), it]));
    const unavailableItems = [];
    const orderItems = [];
    let subtotal = 0;

    for (const id of requestedIds) {
      const qty = qtyById.get(id);
      const item = dbMap.get(id);
      if (!item) {
        unavailableItems.push({ menuItemId: id, name: 'Item', reason: 'NOT_FOUND' });
        continue;
      }
      if (item.availability !== AVAILABILITY.AVAILABLE) {
        unavailableItems.push({
          menuItemId: id,
          name: item.name,
          reason: item.availability,
          availabilityVersion: item.availabilityVersion,
        });
        continue;
      }
      if (qty > 25) {
        throw Errors.badRequest(`Maximum 25 units allowed for ${item.name}`);
      }

      const lineTotal = Math.round(item.price * qty * 100) / 100;
      subtotal += lineTotal;
      orderItems.push({
        menuItemId: item._id,
        name: item.name,
        isVeg: item.isVeg,
        unitPrice: item.price,
        quantity: qty,
        lineTotal,
        prepTimeMinutes: item.prepTimeMinutes,
        availabilityVersionAtCheckout: item.availabilityVersion,
      });
    }

    if (unavailableItems.length > 0) {
      throw Errors.conflict(
        `Some items are currently unavailable: ${unavailableItems.map((i) => i.name).join(', ')}`,
        'ITEMS_UNAVAILABLE',
        { unavailableItems }
      );
    }

    // 3. Server-side total calculation (never trust client totals)
    const packagingFee = Number(settings.packagingFee || 0);
    const deliveryFee = Number(settings.deliveryFee || 0);
    const totalAmount = Math.round((subtotal + packagingFee + deliveryFee) * 100) / 100;
    const amountPaise = Math.round(totalAmount * 100);

    // 4. Verify Razorpay is configured BEFORE creating a payment order (no fake shortcut!)
    const rzp = getRazorpayClient();
    if (!rzp) {
      throw Errors.serviceUnavailable(
        'Payment gateway (Razorpay) is not configured yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.',
        'RAZORPAY_NOT_CONFIGURED'
      );
    }

    const expiresAt = new Date(Date.now() + env.CHECKOUT_EXPIRY_MINUTES * 60 * 1000);
    let pendingOrder;
    try {
      pendingOrder = await Order.create({
        canteenId: env.CANTEEN_ID,
        serviceDate: canteenStatus.serviceDate,
        userId: req.user._id,
        idempotencyKey: idempotencyKey || null,
        customerSnapshot: {
          fullName: customer.fullName,
          mobile: req.user.mobile,
          hostelName: customer.hostelName,
          roomNumber: customer.roomNumber,
        },
        items: orderItems,
        subtotal,
        packagingFee,
        deliveryFee,
        totalAmount,
        amountPaise,
        currency: 'INR',
        notes,
        paymentStatus: PAYMENT_STATUS.PENDING,
        status: ORDER_STATUS.PAYMENT_PENDING,
        checkoutExpiresAt: expiresAt,
        timeline: [
          {
            status: ORDER_STATUS.PAYMENT_PENDING,
            at: new Date(),
            note: 'Order created. Awaiting payment.',
            actorId: req.user._id,
            actorRole: ROLES.STUDENT,
            source: 'API',
          },
        ],
      });
    } catch (err) {
      // Handle simultaneous double-click race cleanly by returning the winning order
      if (err.code === 11000 && idempotencyKey) {
        const winner = await Order.findOne({ userId: req.user._id, idempotencyKey });
        if (winner) return resolveExistingIdempotentOrder(winner, res);
      }
      throw err;
    }

    // 5. Create Razorpay Order via real Orders API
    let rzpOrder;
    try {
      rzpOrder = await rzp.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: `nc_${String(pendingOrder._id).slice(-12)}`,
        notes: {
          internalOrderId: String(pendingOrder._id),
          serviceDate: canteenStatus.serviceDate,
          hostelName: customer.hostelName,
        },
      });
    } catch (err) {
      // Cancel pending internal order cleanly if Razorpay rejects creation
      await Order.updateOne(
        { _id: pendingOrder._id },
        {
          $set: { status: ORDER_STATUS.CANCELLED, paymentStatus: PAYMENT_STATUS.FAILED, cancelledAt: new Date() },
        }
      );
      throw Errors.serviceUnavailable(
        err?.error?.description || 'Failed to initiate payment with Razorpay. Please try again.',
        'RAZORPAY_ORDER_FAILED'
      );
    }

    pendingOrder.razorpayOrderId = rzpOrder.id;
    await pendingOrder.save();

    await Payment.create({
      orderId: pendingOrder._id,
      userId: req.user._id,
      razorpayOrderId: rzpOrder.id,
      amountPaise,
      amountRupees: totalAmount,
      currency: 'INR',
      status: PAYMENT_STATUS.PENDING,
    });

    res.status(201).json({
      order: pendingOrder,
      razorpay: {
        keyId: env.RAZORPAY_KEY_ID,
        orderId: rzpOrder.id,
        amountPaise,
        currency: 'INR',
      },
    });
  })
);

// Student: own orders list (paginated)
router.get(
  '/my',
  authenticate,
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    const filter = {
      userId: req.user._id,
      status: { $ne: ORDER_STATUS.CANCELLED },
      ...buildCursorQuery(req.query.cursor, -1),
    };
    if (req.query.activeOnly === 'true') {
      filter.status = {
        $in: [
          ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
          ORDER_STATUS.ACCEPTED,
          ORDER_STATUS.PREPARING,
          ORDER_STATUS.READY,
        ],
      };
    }

    const docs = await Order.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
    const hasMore = docs.length > limit;
    const orders = hasMore ? docs.slice(0, limit) : docs;
    const nextCursor = hasMore ? encodeCursor(orders[orders.length - 1]) : null;

    res.json({ orders, nextCursor, hasMore });
  })
);

// Student: recent items for Home screen shortcut
router.get(
  '/recent-items',
  authenticate,
  asyncHandler(async (req, res) => {
    const recentOrders = await Order.find({
      userId: req.user._id,
      status: {
        $in: [
          ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
          ORDER_STATUS.ACCEPTED,
          ORDER_STATUS.PREPARING,
          ORDER_STATUS.READY,
          ORDER_STATUS.COMPLETED,
        ],
      },
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('items')
      .lean();

    const seen = new Set();
    const ids = [];
    for (const ord of recentOrders) {
      for (const line of ord.items) {
        const key = String(line.menuItemId);
        if (!seen.has(key)) {
          seen.add(key);
          ids.push(line.menuItemId);
        }
        if (ids.length >= 8) break;
      }
      if (ids.length >= 8) break;
    }

    const items = ids.length
      ? await MenuItem.find({ _id: { $in: ids }, isArchived: false })
          .populate('category', 'name slug')
          .lean()
      : [];

    res.json({ items });
  })
);

// Admin: live order board with cursor pagination (oldest-first for unaccepted orders)
router.get(
  '/admin/list',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
    const { status, serviceDate, search, cursor } = req.query;

    const filter = {};
    if (status && status !== 'ALL') {
      filter.status = status;
    } else {
      filter.status = { $ne: ORDER_STATUS.PAYMENT_PENDING };
    }
    if (serviceDate) filter.serviceDate = serviceDate;

    if (search && String(search).trim()) {
      const safe = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { orderNumber: { $regex: safe, $options: 'i' } },
        { 'customerSnapshot.fullName': { $regex: safe, $options: 'i' } },
        { 'customerSnapshot.hostelName': { $regex: safe, $options: 'i' } },
        { 'customerSnapshot.mobile': { $regex: safe, $options: 'i' } },
        { razorpayPaymentId: { $regex: safe, $options: 'i' } },
      ];
    }

    // Oldest unaccepted order must NEVER be buried
    const sortDir = status === ORDER_STATUS.PAID_AWAITING_ACCEPTANCE ? 1 : -1;
    Object.assign(filter, buildCursorQuery(cursor, sortDir));

    const docs = await Order.find(filter)
      .sort({ createdAt: sortDir, _id: sortDir })
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const orders = hasMore ? docs.slice(0, limit) : docs;
    const nextCursor = hasMore ? encodeCursor(orders[orders.length - 1]) : null;

    res.json({ orders, nextCursor, hasMore });
  })
);

// Single order details (student can only view own orders; admin can view any)
router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const order = await Order.findById(req.params.id).lean();
    if (!order) throw Errors.notFound('Order not found');

    if (req.user.role !== ROLES.ADMIN && String(order.userId) !== String(req.user._id)) {
      throw Errors.forbidden('You can only view your own orders');
    }

    const [payment, refund] = await Promise.all([
      Payment.findOne({ orderId: order._id }).lean(),
      Refund.findOne({ orderId: order._id }).lean(),
    ]);

    res.json({ order, payment, refund });
  })
);

// Admin transitions
router.post(
  '/:id/accept',
  authenticate,
  requireAdmin,
  validate(acceptSchema),
  asyncHandler(async (req, res) => {
    const { order } = await transitionOrderStatus({
      orderId: req.params.id,
      toStatus: ORDER_STATUS.ACCEPTED,
      adminId: req.user._id,
      estimatedPrepMinutes: req.body.estimatedPrepMinutes ?? null,
      source: 'API',
      ip: req.ip,
    });
    res.json({ order });
  })
);

router.post(
  '/:id/reject',
  authenticate,
  requireAdmin,
  validate(rejectSchema),
  asyncHandler(async (req, res) => {
    const { order, refund } = await transitionOrderStatus({
      orderId: req.params.id,
      toStatus: ORDER_STATUS.REJECTED,
      adminId: req.user._id,
      rejectionReason: req.body.reason,
      source: 'API',
      ip: req.ip,
    });
    res.json({ order, refund });
  })
);

router.post(
  '/:id/preparing',
  authenticate,
  requireAdmin,
  validate(acceptSchema),
  asyncHandler(async (req, res) => {
    const { order } = await transitionOrderStatus({
      orderId: req.params.id,
      toStatus: ORDER_STATUS.PREPARING,
      adminId: req.user._id,
      estimatedPrepMinutes: req.body.estimatedPrepMinutes ?? null,
      source: 'API',
      ip: req.ip,
    });
    res.json({ order });
  })
);

router.post(
  '/:id/ready',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { order } = await transitionOrderStatus({
      orderId: req.params.id,
      toStatus: ORDER_STATUS.READY,
      adminId: req.user._id,
      source: 'API',
      ip: req.ip,
    });
    res.json({ order });
  })
);

router.post(
  '/:id/complete',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { order } = await transitionOrderStatus({
      orderId: req.params.id,
      toStatus: ORDER_STATUS.COMPLETED,
      adminId: req.user._id,
      source: 'API',
      ip: req.ip,
    });
    res.json({ order });
  })
);

router.patch(
  '/:id/eta',
  authenticate,
  requireAdmin,
  validate(etaSchema),
  asyncHandler(async (req, res) => {
    const order = await updateOrderEta({
      orderId: req.params.id,
      estimatedPrepMinutes: req.body.estimatedPrepMinutes,
      adminId: req.user._id,
      ip: req.ip,
    });
    res.json({ order });
  })
);

export default router;
