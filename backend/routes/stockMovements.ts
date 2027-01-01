import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { getStockMovements, exportStockMovements } from '../controllers/stockMovementController';
const { protect, requirePermission } = require('../middleware/auth');
const { checkSubscription, checkFeatureAccess } = require('../saas/middleware');
const { Feature } = require('../saas/shared/features');
const getTenantId = require('../utils/getTenantId');

const exportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: (req: any) => {
    const tid = getTenantId(req) || 'anon';
    const uid = req.user?._id ? String(req.user._id) : ipKeyGenerator(req.ip || '127.0.0.1');
    return `sm-export:${String(tid)}:${uid}`;
  },
  message: {
    success: false,
    message: 'Too many export requests. Please wait a minute and try again.'
  },
  standardHeaders: true,
  legacyHeaders: false
});

const router = express.Router();

router.use(protect);
router.use(checkSubscription);
router.use(checkFeatureAccess(Feature.INVENTORY_LEDGER));

router.get('/export', exportLimiter, requirePermission('ledger', 'view', 'inventory'), exportStockMovements);
router.get('/', requirePermission('ledger', 'view', 'inventory'), getStockMovements);

export = router;
