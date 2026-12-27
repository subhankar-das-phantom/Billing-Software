import express from 'express';
import { getPlans, getPlan, createPlan, updatePlan } from '../controllers/planController';

const { protect, requireSuperAdmin } = require('../../middleware/auth');

const router = express.Router();

// Public routes — pricing page
router.get('/', getPlans);
router.get('/:id', getPlan);

// Super-admin routes
router.post('/', protect, requireSuperAdmin, createPlan);
router.put('/:id', protect, requireSuperAdmin, updatePlan);

export default router;
