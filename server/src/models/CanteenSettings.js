import mongoose from 'mongoose';
import { DEFAULT_CLOSE_TIME, DEFAULT_OPEN_TIME, TIMEZONE } from '../utils/constants.js';

const canteenSettingsSchema = new mongoose.Schema(
  {
    canteenId: {
      type: String,
      required: true,
      default: 'main',
    },
    canteenName: {
      type: String,
      default: 'Night Canteen',
      trim: true,
    },
    tagline: {
      type: String,
      default: 'Hot hostel bites till 2 AM',
      trim: true,
    },
    openTime: {
      type: String,
      default: DEFAULT_OPEN_TIME,
      match: /^([01]\d|2[0-3]):([0-5]\d)$/,
    },
    closeTime: {
      type: String,
      default: DEFAULT_CLOSE_TIME,
      match: /^([01]\d|2[0-3]):([0-5]\d)$/,
    },
    timezone: {
      type: String,
      default: TIMEZONE,
    },
    isPaused: {
      type: Boolean,
      default: false,
    },
    pauseMessage: {
      type: String,
      default: 'Kitchen is taking a short break. Back soon!',
      maxlength: 200,
    },
    forceOpenOverride: {
      type: Boolean,
      default: false,
    },
    holidays: {
      type: [String], // YYYY-MM-DD service dates
      default: [],
    },
    defaultPrepTimeMinutes: {
      type: Number,
      default: 15,
      min: 5,
      max: 90,
    },
    maxActiveOrders: {
      type: Number,
      default: 40,
      min: 1,
      max: 500,
    },
    packagingFee: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    deliveryFee: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    hostels: {
      type: [String],
      default: [
        'Gargi Hostel',
        'Aryabhatta Hostel',
        'Ramanujan Hostel',
        'Tagore Hostel',
        'Sarojini Hostel',
        'Bose Hostel',
        'Kalam Hostel',
      ],
    },
    statusVersion: {
      type: Number,
      default: 1,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

canteenSettingsSchema.index({ canteenId: 1 }, { unique: true });

export const CanteenSettings = mongoose.model('CanteenSettings', canteenSettingsSchema);
