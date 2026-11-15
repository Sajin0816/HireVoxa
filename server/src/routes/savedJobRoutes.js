import express from 'express';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { saveJob, removeSavedJob, getSavedJobs } from '../controllers/savedJobController.js';

const router = express.Router();

router.use(protect, authorize('candidate'));

router.get('/', getSavedJobs);
router.post('/:jobId', saveJob);
router.delete('/:jobId', removeSavedJob);

export default router;
