import express from 'express';
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const router = express.Router();
import {
  createDebitNote,
  getDebitNotes,
  getDebitNoteStats,
  getDebitNote,
  getDebitNotesByPurchase,
  getDebitNotesBySupplier,
  cancelDebitNote,
  updateDebitNoteReconciliation
} from '../controllers/debitNoteController';
import { exportDebitNotes } from '../controllers/debitNoteExportController';

const { protect, requirePermission } = require('../middleware/auth');
const {
  createDebitNoteValidator,
  cancelDebitNoteValidator,
  updateDebitNoteReconciliationValidator,
  mongoIdParam,
  validateMongoIdParam,
  paginationQuery
} = require('../middleware/validators');
const { checkSubscription, checkFeatureAccess, checkWriteAccess } = require('../saas/middleware');
const { Feature } = require('../saas/shared/features');
const getTenantId = require('../utils/getTenantId');

// Dedicated rate limiter for heavy export endpoints (prevents authenticated OOM/CPU DoS)
const debitNoteExportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 60 : 15,
  keyGenerator: (req: any) => {
    try {
      const tenant = getTenantId(req);
      const actorId = req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip || '127.0.0.1');
      return `dn-export:${String(tenant)}:${actorId}`;
    } catch {
      return `dn-export:ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`;
    }
  },
  message: {
    success: false,
    message: 'Too many debit note export requests. Please wait a few minutes and try again.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

// Gate under existing Feature.PURCHASES (zero production Plan DB lockout)
router.use(protect);
router.use(checkSubscription);
router.use(checkFeatureAccess(Feature.PURCHASES));

router
  .route('/')
  .get(requirePermission('debitNotes', 'view', 'purchases'), paginationQuery, getDebitNotes)
  .post(
    checkWriteAccess,
    requirePermission('debitNotes', 'create', 'purchases'),
    createDebitNoteValidator,
    createDebitNote
  );

router.get('/stats', requirePermission('debitNotes', 'view', 'purchases'), getDebitNoteStats);
router.get('/export', debitNoteExportLimiter, requirePermission('debitNotes', 'view', 'purchases'), exportDebitNotes);

router.get(
  '/purchase/:purchaseId',
  requirePermission('debitNotes', 'view', 'purchases'),
  validateMongoIdParam('purchaseId'),
  getDebitNotesByPurchase
);

router.get(
  '/supplier/:supplierId',
  requirePermission('debitNotes', 'view', 'purchases'),
  validateMongoIdParam('supplierId'),
  paginationQuery,
  getDebitNotesBySupplier
);

router.get('/:id', requirePermission('debitNotes', 'view', 'purchases'), mongoIdParam, getDebitNote);

router.post(
  '/:id/cancel',
  checkWriteAccess,
  requirePermission('debitNotes', 'cancel', 'purchases'),
  cancelDebitNoteValidator,
  cancelDebitNote
);

// Dedicated reconciliation permission — strictly NO legacy fallback to purchases!
router.patch(
  '/:id/reconciliation',
  checkWriteAccess,
  requirePermission('debitNotes', 'reconcile'),
  updateDebitNoteReconciliationValidator,
  updateDebitNoteReconciliation
);

export = router;
