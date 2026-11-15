import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  createTicket,
  getMyTickets,
  getTicketById
} from '../controllers/supportController.js';

const router = express.Router();

router.use(protect);

router.post('/', createTicket);
router.get('/', getMyTickets);
router.post('/tickets', createTicket);
router.get('/tickets', getMyTickets);
router.get('/tickets/:id', getTicketById);
router.get('/:id', getTicketById);

export default router;
