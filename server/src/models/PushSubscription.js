import mongoose from 'mongoose';
import { ROLES } from '../utils/constants.js';

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
    },
    expirationTime: {
      type: Number,
      default: null,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    deviceLabel: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Browser Device',
    },
    userAgent: {
      type: String,
      maxlength: 300,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastDeliveredAt: {
      type: Date,
      default: null,
    },
    lastErrorAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
    failureCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ role: 1, isActive: 1 });

export const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);
