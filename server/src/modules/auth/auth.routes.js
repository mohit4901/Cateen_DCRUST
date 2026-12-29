import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../../models/User.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Errors } from '../../utils/errors.js';
import { ROLES } from '../../utils/constants.js';
import { validate } from '../../middleware/validate.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import {
  authenticate,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
} from '../../middleware/auth.js';
import { isSmsOtpConfigured } from '../../services/smsService.js';

const router = Router();

export const SECURITY_QUESTIONS = [
  'What is your favourite late-night food?',
  'What is your hometown?',
  'What was your school name?',
  'What is your pet name / nickname?',
  'What is your best friend name?',
];

const normalizeAnswer = (ans) => String(ans || '').trim().toLowerCase().replace(/\s+/g, ' ');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(80),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  hostelName: z.string().trim().min(2, 'Hostel name is required').max(80),
  roomNumber: z.string().trim().min(1, 'Room number is required').max(30),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  securityQuestion: z.string().trim().min(5).max(160).optional(),
  securityAnswer: z.string().trim().min(2, 'Answer must be at least 2 characters').max(100).optional(),
});

const forgotQuestionSchema = z.object({
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
});

const forgotResetSchema = z.object({
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  securityAnswer: z.string().trim().min(1, 'Security answer is required').max(100),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(100),
});

const loginSchema = z.object({
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  password: z.string().min(1, 'Password is required'),
});

router.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const {
      fullName,
      mobile,
      password,
      hostelName,
      roomNumber,
      email,
      securityQuestion,
      securityAnswer,
    } = req.body;

    const existing = await User.findOne({ mobile });
    if (existing) {
      throw Errors.conflict('An account with this mobile number already exists', 'MOBILE_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const securityAnswerHash =
      securityQuestion && securityAnswer
        ? await bcrypt.hash(normalizeAnswer(securityAnswer), 10)
        : null;

    const user = await User.create({
      fullName,
      mobile,
      email: email || null,
      passwordHash,
      hostelName,
      roomNumber,
      role: ROLES.STUDENT,
      securityQuestion: securityQuestion || null,
      securityAnswerHash,
      lastLoginAt: new Date(),
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    res.status(201).json({
      user: user.toJSON(),
      token,
      smsOtpConfigured: isSmsOtpConfigured(),
    });
  })
);

router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { mobile, password } = req.body;
    const user = await User.findOne({ mobile }).select('+passwordHash');
    if (!user || !user.isActive) {
      throw Errors.unauthorized('Invalid mobile number or password', 'INVALID_CREDENTIALS');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw Errors.unauthorized('Invalid mobile number or password', 'INVALID_CREDENTIALS');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    res.json({
      user: user.toJSON(),
      token,
    });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      user: req.user.toJSON(),
      smsOtpConfigured: isSmsOtpConfigured(),
    });
  })
);

router.get('/security-questions', (_req, res) => {
  res.json({ questions: SECURITY_QUESTIONS });
});

router.post(
  '/forgot-password/question',
  authLimiter,
  validate(forgotQuestionSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ mobile: req.body.mobile }).select(
      'securityQuestion isActive'
    );
    if (!user || !user.isActive || !user.securityQuestion) {
      throw Errors.notFound(
        'No security question found for this mobile number. Contact the canteen admin.',
        'SECURITY_QUESTION_NOT_SET'
      );
    }
    res.json({ question: user.securityQuestion });
  })
);

router.post(
  '/forgot-password/reset',
  authLimiter,
  validate(forgotResetSchema),
  asyncHandler(async (req, res) => {
    const { mobile, securityAnswer, newPassword } = req.body;
    const user = await User.findOne({ mobile }).select('+securityAnswerHash');
    if (!user || !user.isActive || !user.securityAnswerHash) {
      throw Errors.unauthorized('Verification failed', 'INVALID_RECOVERY');
    }

    const ok = await bcrypt.compare(normalizeAnswer(securityAnswer), user.securityAnswerHash);
    if (!ok) {
      throw Errors.unauthorized('Incorrect security answer. Please try again.', 'WRONG_ANSWER');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    res.json({ ok: true, message: 'Password updated! You can now sign in with your new password.' });
  })
);

router.get('/capabilities', (_req, res) => {
  res.json({
    smsOtpConfigured: isSmsOtpConfigured(),
    passwordAuth: true,
    securityQuestionRecovery: true,
  });
});

export default router;
