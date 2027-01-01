const mongoose = require('mongoose');

const CREDIT_NOTE_NUMBER_UNIQUE_INDEX = 'uniq_cn_tenant_number';
const CREDIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX = 'uniq_cn_tenant_create_req_id';

const stockRestorationSliceSchema = new mongoose.Schema({
  representationAtRestoration: {
    type: String,
    enum: ['BATCH', 'FREE'],
    required: true
  },
  restoredBatchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    default: null
  },
  restoredBatchNo: {
    type: String,
    default: null
  },
  expiryDate: {
    type: Date,
    default: null
  },
  rate: {
    type: Number,
    default: 0
  },
  mrp: {
    type: Number,
    default: 0
  },
  gstPercent: {
    type: Number,
    default: 0
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  restorationStrategy: {
    type: String,
    enum: ['ORIGINAL_BATCH', 'MATCHING_ACTIVE_BATCH', 'NEW_RESTORATION_BATCH', 'FREE_STOCK'],
    required: true
  },
  stockMovementId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockMovement',
    required: true
  }
}, { _id: false });

const stockReDeductionSliceSchema = new mongoose.Schema({
  representationAtReDeduction: {
    type: String,
    enum: ['BATCH', 'FREE'],
    required: true
  },
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    default: null
  },
  batchNo: {
    type: String,
    default: null
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  reDeductedAt: {
    type: Date,
    default: Date.now
  },
  sourceMovementId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockMovement',
    required: true
  },
  reversalStockMovementId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockMovement',
    required: true
  }
}, { _id: false });

const creditNoteItemSchema = new mongoose.Schema({
  invoiceItemId: {
    type: mongoose.Schema.Types.ObjectId
  },
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    default: null
  },
  batchNo: {
    type: String,
    default: ''
  },
  expiryDate: {
    type: Date,
    default: null
  },
  hsnCode: {
    type: String,
    default: ''
  },
  pack: {
    type: String,
    default: ''
  },
  mrp: {
    type: Number,
    default: 0
  },
  productName: {
    type: String,
    required: true
  },
  quantityReturned: {
    type: Number,
    required: true,
    min: 0
  },
  freeQuantityReturned: {
    type: Number,
    default: 0,
    min: 0
  },
  physicalQuantityReturned: {
    type: Number,
    default: function () {
      return (Number(this.quantityReturned) || 0) + (Number(this.freeQuantityReturned) || 0);
    },
    min: 1
  },
  rate: {
    type: Number,
    required: true,
    min: 0
  },
  schemeDiscount: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  gstPercent: {
    type: Number,
    required: true
  },
  // Calculated monetary fields (exact 2-decimal outputs from BigInt paise engine)
  baseAmount: {
    type: Number,
    default: 0
  },
  discountAmount: {
    type: Number,
    default: 0
  },
  taxableAmount: {
    type: Number,
    required: true
  },
  gstAmount: {
    type: Number,
    required: true
  },
  cgstAmount: {
    type: Number,
    required: true
  },
  sgstAmount: {
    type: Number,
    required: true
  },
  igstAmount: {
    type: Number,
    default: 0
  },
  totalAmount: {
    type: Number,
    required: true
  },
  freeUnitTaxTreatment: {
    type: String,
    enum: ['NONE', 'NO_GST_RATE_ON_ORIGINAL_LINE', 'PROPORTIONAL_GST_REVIEW_REQUIRED'],
    default: 'NONE'
  },
  stockRestorations: {
    type: [stockRestorationSliceSchema],
    default: []
  },
  stockReDeductions: {
    type: [stockReDeductionSliceSchema],
    default: []
  }
});

const creditNoteSchema = new mongoose.Schema({
  tenantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    required: true
  },
  creditNoteNumber: {
    type: String,
    required: true
  },
  financialYear: {
    type: String,
    trim: true,
    default: ''
  },
  creditNoteDate: {
    type: Date,
    default: Date.now
  },
  invoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Invoice',
    required: true
  },
  // Snapshot of original invoice metadata for CGST Section 34(1) / Rule 53(1A) compliance
  invoiceNumber: {
    type: String,
    required: true
  },
  invoiceDate: {
    type: Date,
    default: null
  },
  // Customer snapshot
  customer: {
    _id: mongoose.Schema.Types.ObjectId,
    customerName: String,
    address: String,
    phone: String,
    gstin: String,
    dlNo: String
  },
  // Distributor/Firm snapshot
  distributor: {
    firmName: String,
    firmAddress: String,
    firmPhone: String,
    firmGSTIN: String,
    firmDL: String
  },
  items: [creditNoteItemSchema],
  isIGST: {
    type: Boolean,
    default: false
  },
  hasFreeUnitGstReview: {
    type: Boolean,
    default: false
  },
  // Credit note totals
  totals: {
    baseAmount: {
      type: Number,
      default: 0
    },
    totalDiscount: {
      type: Number,
      default: 0
    },
    totalTaxable: {
      type: Number,
      required: true
    },
    totalGST: {
      type: Number,
      required: true
    },
    totalCGST: {
      type: Number,
      required: true
    },
    totalSGST: {
      type: Number,
      required: true
    },
    totalIGST: {
      type: Number,
      default: 0
    },
    rawNetTotal: {
      type: Number
    },
    roundOff: {
      type: Number,
      default: 0
    },
    netTotal: {
      type: Number,
      required: true
    },
    amountInWords: {
      type: String,
      default: ''
    }
  },
  reasonCategory: {
    type: String,
    enum: [
      'DAMAGED',
      'EXPIRED',
      'WRONG_ITEM',
      'EXCESS_STOCK',
      'QUALITY_ISSUE',
      'SHORT_SUPPLY',
      'RATE_DISPUTE',
      'OTHER'
    ],
    default: 'OTHER'
  },
  reason: {
    type: String,
    trim: true,
    maxlength: 500,
    default: ''
  },
  status: {
    type: String,
    enum: ['ISSUED', 'CANCELLED'],
    default: 'ISSUED'
  },
  createRequestId: {
    type: String,
    trim: true,
    maxlength: 120
  },
  requestFingerprint: {
    type: String,
    trim: true
  },
  createdBy: {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: 'createdBy.userModel'
    },
    userModel: {
      type: String,
      enum: ['Admin', 'Employee'],
      default: 'Admin'
    }
  },
  cancelledBy: {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: 'cancelledBy.userModel'
    },
    userModel: {
      type: String,
      enum: ['Admin', 'Employee']
    }
  },
  cancelledAt: {
    type: Date
  },
  cancelReason: {
    type: String,
    trim: true,
    maxlength: 500
  }
}, {
  timestamps: true
});

// Clean ESR compound indexes (all strictly tenant-scoped; zero redundant global indexes)
creditNoteSchema.index(
  { tenantId: 1, creditNoteNumber: 1 },
  { unique: true, name: CREDIT_NOTE_NUMBER_UNIQUE_INDEX }
);
creditNoteSchema.index(
  { tenantId: 1, createRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { createRequestId: { $exists: true, $type: 'string' } },
    name: CREDIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX
  }
);
creditNoteSchema.index({ tenantId: 1, creditNoteDate: -1, _id: -1 });
creditNoteSchema.index({ tenantId: 1, status: 1, creditNoteDate: -1, _id: -1 });
creditNoteSchema.index({ tenantId: 1, invoiceId: 1, status: 1 });
creditNoteSchema.index({ tenantId: 1, 'customer._id': 1, creditNoteDate: -1, _id: -1 });
creditNoteSchema.index({ tenantId: 1, 'customer._id': 1, status: 1, creditNoteDate: -1 });
creditNoteSchema.index({ tenantId: 1, createdAt: -1 });

const CreditNote = mongoose.model('CreditNote', creditNoteSchema);
CreditNote.CREDIT_NOTE_NUMBER_UNIQUE_INDEX = CREDIT_NOTE_NUMBER_UNIQUE_INDEX;
CreditNote.CREDIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX = CREDIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX;

module.exports = CreditNote;
