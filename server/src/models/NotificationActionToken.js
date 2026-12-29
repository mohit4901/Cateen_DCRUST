import mongoose from 'mongoose';

/**
 * Short-lived, single-use, order-specific, subscription-bound action token.
 * NEVER embed long-lived JWTs or secrets inside a Web Push payload.
 */
const notificationActionTokenSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PushSubscription',
      required: true,
    },
    allowedActions: {
      type: [String],
      default: ['ACCEPT', 'REJECT'],
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    usedAction: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

notificationActionTokenSchema.index({ tokenHash: 1 }, { unique: true });
notificationActionTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const NotificationActionToken = mongoose.model(
  'NotificationActionToken',
  notificationActionTokenSchema
);
