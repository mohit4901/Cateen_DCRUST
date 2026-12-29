import mongoose from 'mongoose';

const orderCounterSchema = new mongoose.Schema(
  {
    canteenId: {
      type: String,
      required: true,
    },
    serviceDate: {
      type: String, // YYYY-MM-DD night session date
      required: true,
    },
    seq: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

orderCounterSchema.index({ canteenId: 1, serviceDate: 1 }, { unique: true });

export const OrderCounter = mongoose.model('OrderCounter', orderCounterSchema);
