import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Errors } from '../../utils/errors.js';

const router = Router();

const securityQuestionSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  securityQuestion: z.string().trim().min(5, 'Select or enter a security question').max(160),
  securityAnswer: z.string().trim().min(2, 'Answer must be at least 2 characters').max(100),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  hostelName: z.string().trim().min(2).max(80).optional(),
  roomNumber: z.string().trim().min(1).max(30).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  vegPreference: z.enum(['ALL', 'VEG', 'NON_VEG']).optional(),
});

router.patch(
  '/me',
  authenticate,
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const allowed = {};
    for (const key of ['fullName', 'hostelName', 'roomNumber', 'vegPreference']) {
      if (req.body[key] !== undefined) allowed[key] = req.body[key];
    }
    if (req.body.email !== undefined) {
      allowed.email = req.body.email || null;
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: allowed },
      { new: true, runValidators: true }
    ).select('-passwordHash');

    res.json({ user: updated });
  })
);

router.patch(
  '/me/security-question',
  authenticate,
  validate(securityQuestionSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) throw Errors.notFound('User not found');

    const ok = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!ok) throw Errors.unauthorized('Current password is incorrect', 'INVALID_PASSWORD');

    const normalized = req.body.securityAnswer.trim().toLowerCase().replace(/\s+/g, ' ');
    user.securityQuestion = req.body.securityQuestion;
    user.securityAnswerHash = await bcrypt.hash(normalized, 10);
    await user.save();

    res.json({ ok: true, securityQuestion: user.securityQuestion });
  })
);

export default router;
