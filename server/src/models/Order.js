import mongoose from 'mongoose';
import { ORDER_STATUS, PAYMENT_STATUS } from '../utils/constants.js';

const orderItemSnapshotSchema = new mongoose.Schema(
  {
    menuItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    isVeg: {
      type: Boolean,
      required: true,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 1,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 25,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 1,
    },
    prepTimeMinutes: {
      type: Number,
      default: 15,
    },
    availabilityVersionAtCheckout: {
      type: Number,
      required: true,
    },
  },
  { _id: false }
);

const timelineEntrySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    note: { type: String, default: '' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: 'SYSTEM' },
    source: { type: String, default: 'API' }, // API, WEBHOOK, PUSH_ACTION, WORKER
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    canteenId: {
      type: String,
      required: true,
      default: 'main',
    },
    serviceDate: {
      type: String, // YYYY-MM-DD night-session date
      required: true,
    },
    // Allocated atomically ONCE when payment is captured — never on pending checkout
    orderSequence: {
      type: Number,
      default: null,
    },
    orderNumber: {
      type: String, // e.g., "#001"
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    idempotencyKey: {
      type: String,
      default: null,
    },
    customerSnapshot: {
      fullName: { type: String, required: true, trim: true },
      mobile: { type: String, required: true, trim: true },
      hostelName: { type: String, required: true, trim: true },
      roomNumber: { type: String, required: true, trim: true },
    },
    items: {
      type: [orderItemSnapshotSchema],
      required: true,
      validate: [(arr) => arr.length > 0, 'Order must contain at least one item'],
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    packagingFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    deliveryFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    // Payment and fulfillment states are strictly separated
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
    },
    status: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PAYMENT_PENDING,
    },
    razorpayOrderId: {
      type: String,
      default: null,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    estimatedPrepMinutes: {
      type: Number,
      default: null,
    },
    etaAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    processedByAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    checkoutExpiresAt: {
      type: Date,
      default: null,
    },
    paidAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    preparingAt: { type: Date, default: null },
    readyAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    availabilityConflictOnCapture: {
      type: Boolean,
      default: false,
    },
    availabilityConflictItems: {
      type: [String],
      default: [],
    },
    timeline: {
      type: [timelineEntrySchema],
      default: [],
    },
    version: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true }
);

// Unique night-session order number (sparse so pending orders without a number don't collide)
orderSchema.index(
  { canteenId: 1, serviceDate: 1, orderSequence: 1 },
  {
    unique: true,
    partialFilterExpression: { orderSequence: { $type: 'number' } },
  }
);
orderSchema.index(
  { razorpayOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayOrderId: { $type: 'string' } },
  }
);
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: 1 });
orderSchema.index({ serviceDate: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, checkoutExpiresAt: 1 });

export const Order = mongoose.model('Order', orderSchema);
