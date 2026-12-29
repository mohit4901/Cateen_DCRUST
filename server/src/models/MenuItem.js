import mongoose from 'mongoose';
import { AVAILABILITY } from '../utils/constants.js';

/**
 * Manual availability system — NO numeric stock counts by design.
 * Owners only toggle AVAILABLE / SOLD_OUT / PAUSED.
 */
const menuItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    imageUrl: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 1,
      max: 10000,
    },
    isVeg: {
      type: Boolean,
      required: true,
      default: true,
    },
    prepTimeMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 120,
      default: 15,
    },
    availability: {
      type: String,
      enum: Object.values(AVAILABILITY),
      default: AVAILABILITY.AVAILABLE,
    },
    availabilityVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    availabilityUpdatedAt: {
      type: Date,
      default: Date.now,
    },
    availabilityUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    orderCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    tags: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

menuItemSchema.index({ isArchived: 1, availability: 1, category: 1 });
menuItemSchema.index({ isArchived: 1, isPopular: -1, orderCount: -1 });
menuItemSchema.index({ name: 'text', description: 'text', tags: 'text' });

export const MenuItem = mongoose.model('MenuItem', menuItemSchema);
