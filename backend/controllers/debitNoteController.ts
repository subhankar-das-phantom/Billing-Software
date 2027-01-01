import { Request, Response, NextFunction } from 'express';
import { debitNoteService } from '../services/debitNoteService';

const getTenantId = require('../utils/getTenantId');
const { getAttribution } = require('../middleware/auth');

const handleControllerError = (res: Response, next: NextFunction, error: any) => {
  if (error?.statusCode) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message
    });
  }
  return next(error);
};

// @desc    Create a Purchase Return Debit Note
// @route   POST /api/debit-notes
// @access  Private (debitNotes: create, fallback purchases: create)
export const createDebitNote = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const createdBy = getAttribution(req);

    // Cross-batch substitution requires Admin or explicit batches.edit permission
    const isAdmin = req.userRole === 'admin';
    const hasBatchEditPerm = Boolean(
      isAdmin ||
      req.user?.permissions?.get?.('batches')?.edit ||
      req.user?.permissions?.batches?.edit
    );

    const { debitNote, idempotentReplay } = await debitNoteService.createDebitNote(
      tenantId,
      req.body,
      createdBy,
      { canSubstituteBatches: hasBatchEditPerm }
    );

    res.status(idempotentReplay ? 200 : 201).json({
      success: true,
      idempotentReplay,
      message: idempotentReplay
        ? 'Debit note already created for this request'
        : 'Purchase return debit note created successfully',
      debitNote
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Get paginated Debit Notes register
// @route   GET /api/debit-notes
// @access  Private (debitNotes: view, fallback purchases: view)
export const getDebitNotes = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

    const result = await debitNoteService.getDebitNotes(
      tenantId,
      {
        status: req.query.status,
        supplierId: req.query.supplierId,
        purchaseId: req.query.purchaseId,
        reasonCategory: req.query.reasonCategory,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
        search: req.query.search
      },
      page,
      limit
    );

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Get Debit Note KPI summary stats
// @route   GET /api/debit-notes/stats
// @access  Private (debitNotes: view, fallback purchases: view)
export const getDebitNoteStats = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const stats = await debitNoteService.getDebitNoteStats(tenantId);

    res.status(200).json({
      success: true,
      stats
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Get single Debit Note by ID
// @route   GET /api/debit-notes/:id
// @access  Private (debitNotes: view, fallback purchases: view)
export const getDebitNote = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const debitNote = await debitNoteService.getDebitNoteById(tenantId, req.params.id);

    if (!debitNote) {
      return res.status(404).json({
        success: false,
        message: 'Debit note not found'
      });
    }

    res.status(200).json({
      success: true,
      debitNote
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Get Debit Notes + cumulative return eligibility & live stock for a Purchase
// @route   GET /api/debit-notes/purchase/:purchaseId
// @access  Private (debitNotes: view, fallback purchases: view)
export const getDebitNotesByPurchase = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const result = await debitNoteService.getDebitNotesByPurchase(tenantId, req.params.purchaseId);

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Get Debit Notes for a Supplier
// @route   GET /api/debit-notes/supplier/:supplierId
// @access  Private (debitNotes: view, fallback purchases: view)
export const getDebitNotesBySupplier = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

    const result = await debitNoteService.getDebitNotesBySupplier(
      tenantId,
      req.params.supplierId,
      page,
      limit
    );

    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Atomically cancel an ISSUED Debit Note and restore inventory
// @route   POST /api/debit-notes/:id/cancel
// @access  Private (debitNotes: cancel, fallback purchases: cancel)
export const cancelDebitNote = async (req: Request | any, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const cancelledBy = getAttribution(req);
    const cancelReason = req.body?.cancelReason || req.body?.reason || '';

    const debitNote = await debitNoteService.cancelDebitNote(
      tenantId,
      req.params.id,
      cancelReason,
      cancelledBy
    );

    res.status(200).json({
      success: true,
      message: 'Debit note cancelled successfully. Inventory restored.',
      debitNote
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};

// @desc    Update supplier acceptance or GST reconciliation status (append-only audited)
// @route   PATCH /api/debit-notes/:id/reconciliation
// @access  Private (debitNotes: reconcile ONLY — no legacy fallback)
export const updateDebitNoteReconciliation = async (
  req: Request | any,
  res: Response,
  next: NextFunction
) => {
  try {
    const tenantId = getTenantId(req);
    const changedBy = getAttribution(req);
    const isAdminUser = req.userRole === 'admin';

    const debitNote = await debitNoteService.updateDebitNoteReconciliation(
      tenantId,
      req.params.id,
      req.body,
      changedBy,
      isAdminUser
    );

    res.status(200).json({
      success: true,
      message: 'Reconciliation status updated successfully',
      debitNote
    });
  } catch (error) {
    handleControllerError(res, next, error);
  }
};
