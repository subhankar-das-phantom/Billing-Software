const { creditNoteService } = require('../services/creditNoteService');
const { getAttribution } = require('../middleware/auth');
const getTenantId = require('../utils/getTenantId');

const handleError = (err, res, next) => {
  if (err?.statusCode) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message
    });
  }
  return next(err);
};

// @desc    Create credit note (sales return — GST Section 34(1))
// @route   POST /api/credit-notes
// @access  Private
exports.createCreditNote = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const actor = getAttribution(req);
    const { creditNote, replayed } = await creditNoteService.createCreditNote(tenantId, req.body, actor);

    return res.status(replayed ? 200 : 201).json({
      success: true,
      replayed,
      creditNote
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Cancel an issued credit note atomically
// @route   POST /api/credit-notes/:id/cancel
// @access  Private (creditNotes.cancel)
exports.cancelCreditNote = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const actor = getAttribution(req);
    const creditNote = await creditNoteService.cancelCreditNote(
      tenantId,
      req.params.id,
      req.body?.cancelReason || req.body?.reason || '',
      actor
    );

    return res.status(200).json({
      success: true,
      message: 'Credit note cancelled and inventory/balances reconciled',
      creditNote
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Get credit notes register (filtered, searchable, paginated)
// @route   GET /api/credit-notes
// @access  Private
exports.getCreditNotes = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const result = await creditNoteService.getCreditNotes(tenantId, req.query);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Get credit note register KPI statistics
// @route   GET /api/credit-notes/stats
// @access  Private
exports.getCreditNoteStats = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const stats = await creditNoteService.getCreditNoteStats(tenantId);
    return res.status(200).json({
      success: true,
      stats
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Get credit notes for an invoice (+ returnSummary excluding cancelled)
// @route   GET /api/credit-notes/invoice/:invoiceId
// @access  Private
exports.getCreditNotesByInvoice = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const result = await creditNoteService.getCreditNotesByInvoice(tenantId, req.params.invoiceId);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Get credit notes for a customer
// @route   GET /api/credit-notes/customer/:customerId
// @access  Private
exports.getCreditNotesByCustomer = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const result = await creditNoteService.getCreditNotesByCustomer(tenantId, req.params.customerId, req.query);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};

// @desc    Get single credit note by ID
// @route   GET /api/credit-notes/:id
// @access  Private
exports.getCreditNote = async (req, res, next) => {
  try {
    const tenantId = getTenantId(req);
    const creditNote = await creditNoteService.getCreditNoteById(tenantId, req.params.id);
    return res.status(200).json({
      success: true,
      creditNote
    });
  } catch (err) {
    return handleError(err, res, next);
  }
};
