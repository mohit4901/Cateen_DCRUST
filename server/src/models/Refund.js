import mongoose from 'mongoose';
import { REFUND_STATUS } from '../utils/constants.js';

const refundSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    razorpayPaymentId: {
      type: String,
      required: true,
    },
    razorpayRefundId: {
      type: String,
      default: null,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
    },
    amountRupees: {
      type: Number,
      required: true,
      min: 1,
    },
    reason: {
      type: String,
      default: 'Order rejected by canteen',
      maxlength: 250,
    },
    status: {
      type: String,
      enum: Object.values(REFUND_STATUS),
      default: REFUND_STATUS.PENDING,
    },
    initiatedByAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    lastError: {
      type: String,
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

refundSchema.index({ orderId: 1 }, { unique: true });
refundSchema.index({ idempotencyKey: 1 }, { unique: true });
refundSchema.index(
  { razorpayRefundId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayRefundId: { $type: 'string' } },
  }
);
refundSchema.index({ status: 1, createdAt: 1 });

export const Refund = mongoose.model('Refund', refundSchema);
