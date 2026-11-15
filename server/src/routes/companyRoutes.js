import express from 'express';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { getMyCompany, updateMyCompany } from '../controllers/companyController.js';

const router = express.Router();

router.get('/my-company', protect, authorize('company', 'admin'), getMyCompany);
router.patch('/my-company', protect, authorize('company', 'admin'), updateMyCompany);
router.get('/profile', protect, authorize('company', 'admin'), getMyCompany);
router.patch('/profile', protect, authorize('company', 'admin'), updateMyCompany);

export default router;
