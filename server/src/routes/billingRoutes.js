import { Router } from 'express';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { requireAdmin, requirePermission, PERMISSIONS } from '../middleware/adminAuthMiddleware.js';
import {
  getPricingConfig,
  getCompanyBilling,
  createSubscription,
  cancelSubscription,
  payPlacementFee,
  handleWebhook,
  getAdminBillingMetrics,
  adminGenerateInvoice,
  adminWaivePlacementFee,
  adminDisputePlacementFee,
  adminExportBillingCSV
} from '../controllers/billingController.js';

const router = Router();

// Public Pricing Configuration
router.get('/pricing', getPricingConfig);

// Recruiter Billing Operations
router.get('/company', protect, authorize('company', 'admin'), getCompanyBilling);
router.post('/subscribe', protect, authorize('company'), createSubscription);
router.post('/cancel', protect, authorize('company'), cancelSubscription);
router.post('/placements/:id/pay', protect, authorize('company', 'admin'), payPlacementFee);

// Webhook listener (provider callbacks)
router.post('/webhook', handleWebhook);

// Admin Governance & Revenue Operations
// Gated by fine-grained permissions: VIEW_FINANCIALS for reads/exports, MANAGE_FINANCIALS for state/money mutations
router.get('/admin/metrics', protect, requireAdmin, requirePermission(PERMISSIONS.VIEW_FINANCIALS), getAdminBillingMetrics);
router.post('/admin/invoices/generate', protect, requireAdmin, requirePermission(PERMISSIONS.MANAGE_FINANCIALS), adminGenerateInvoice);
router.post('/admin/placements/:id/waive', protect, requireAdmin, requirePermission(PERMISSIONS.MANAGE_FINANCIALS), adminWaivePlacementFee);
router.post('/admin/placements/:id/dispute', protect, requireAdmin, requirePermission(PERMISSIONS.MANAGE_FINANCIALS), adminDisputePlacementFee);
router.get('/admin/export', protect, requireAdmin, requirePermission(PERMISSIONS.VIEW_FINANCIALS), adminExportBillingCSV);

export default router;
