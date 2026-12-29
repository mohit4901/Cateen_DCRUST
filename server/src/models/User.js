import mongoose from 'mongoose';
import { ROLES } from '../utils/constants.js';

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    mobile: {
      type: String,
      required: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    hostelName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    roomNumber: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      default: ROLES.STUDENT,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    vegPreference: {
      type: String,
      enum: ['ALL', 'VEG', 'NON_VEG'],
      default: 'ALL',
    },
    securityQuestion: {
      type: String,
      trim: true,
      maxlength: 160,
      default: null,
    },
    securityAnswerHash: {
      type: String,
      default: null,
      select: false,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.securityAnswerHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.index({ mobile: 1 }, { unique: true });
userSchema.index({ role: 1, isActive: 1 });

export const User = mongoose.model('User', userSchema);
