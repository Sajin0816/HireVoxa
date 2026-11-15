import express from 'express';
import {
  register,
  login,
  getMe,
  demoLogin,
  logout,
  acceptInvitation,
  forgotPassword,
  resetPassword
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  loginRateLimiter,
  registerRateLimiter,
  forgotPasswordRateLimiter,
  resetPasswordRateLimiter
} from '../middleware/rateLimiter.js';

const router = express.Router();

router.post('/register', registerRateLimiter, register);
router.post('/login', loginRateLimiter, login);
router.post('/demo-login', demoLogin);
router.post('/logout', logout);
router.post('/accept-invitation', acceptInvitation);
router.post('/forgot-password', forgotPasswordRateLimiter, forgotPassword);
router.post('/reset-password', resetPasswordRateLimiter, resetPassword);
router.get('/me', protect, getMe);

export default router;
