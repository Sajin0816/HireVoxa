import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { getUserSettings, updateUserSettings } from '../controllers/userController.js';

const router = express.Router();

router.get('/settings', protect, getUserSettings);
router.patch('/settings', protect, updateUserSettings);

export default router;
