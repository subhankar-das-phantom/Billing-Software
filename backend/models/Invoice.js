const mongoose = require('mongoose');

// Embedded product snapshot for invoice items
const invoiceItemSchema = new mongoose.Schema({
  product: {
    _id: mongoose.Schema.Types.ObjectId,
    productName: String,
    hsnCode: String,
    pack: String,
    batchNo: String,
    expiryDate: Date,
    newMRP: Number,
    gstPercentage: Number
  },
  batchAllocations: [{
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch'
    },
    batchNo: String,
    quantity: {
      type: Number,
      required: true
    },
    expiryDate: Date,
    rate: Number,
    mrp: Number,
    gstPercent: Number
  }],
  allocationMode: {
    type: String,
    enum: ['AUTO', 'MANUAL'],
    default: 'AUTO'
  },
  quantitySold: {
    type: Number,
    required: true,
    min: 0
  },
  freeQuantity: {
    type: Number,
    default: 0,
    min: 0
  },
  ratePerUnit: {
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
  // Calculated fields
  baseAmount: {
    type: Number,
    required: true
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
  }
});

const invoiceSchema = new mongoose.Schema({
  tenantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    required: true,
    index: true
  },
  invoiceNumber: {
    type: String,
    required: true
  },
  invoiceDate: {
    type: Date,
    default: Date.now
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
    firmDL: String,
    paymentInformation: {
      enabled: Boolean,
      upiId: String,
      accountNumber: String,
      ifscCode: String
    }
  },
  // Invoice items
  items: [invoiceItemSchema],
  // Invoice totals
  totals: {
    baseAmount: {
      type: Number,
      required: true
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
    finalTotal: {
      type: Number
    },
    amountInWords: {
      type: String
    }
  },
  paymentType: {
    type: String,
    enum: ['Cash', 'Credit'],
    default: 'Credit'
  },
  isIGST: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    enum: ['Created', 'Printed', 'Cancelled'],
    default: 'Created'
  },
  notes: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: ''
  },
  // Multi-store & Cash Register tracking
  storeId: {
    type: String,
    trim: true,
    default: null,
    index: true
  },
  branchId: {
    type: String,
    trim: true,
    default: null,
    index: true
  },
  registerId: {
    type: String,
    trim: true,
    default: null,
    index: true
  },
  createRequestId: {
    type: String,
    trim: true,
    maxlength: 120
  },
  // Payment tracking fields
  paidAmount: {
    type: Number,
    default: 0
  },
  paymentStatus: {
    type: String,
    enum: ['Unpaid', 'Partial', 'Paid'],
    default: 'Unpaid'
  },
  dueDate: {
    type: Date
  },
  // Parent concurrency boundary for Credit Notes, invoice edits, cancellation & tax-type toggles
  activeCreditNoteCount: {
    type: Number,
    default: 0,
    min: 0
  },
  concurrencyVersion: {
    type: Number,
    default: 0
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
  }
}, {
  timestamps: true
});

// Indexes
invoiceSchema.index({ tenantId: 1, invoiceDate: -1, _id: -1 });
invoiceSchema.index({ tenantId: 1, invoiceDate: -1 });
invoiceSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ tenantId: 1, createdAt: -1 });
invoiceSchema.index({ tenantId: 1, customer: 1 });
invoiceSchema.index({ invoiceDate: -1 });
invoiceSchema.index({ 'customer.customerName': 1 });
invoiceSchema.index({ 'customer._id': 1 });
invoiceSchema.index({ 'customer._id': 1, invoiceDate: 1 });
invoiceSchema.index({ 'customer._id': 1, invoiceDate: -1 });
invoiceSchema.index({ status: 1 });
invoiceSchema.index({ tenantId: 1, status: 1, paymentStatus: 1, invoiceDate: -1 });
invoiceSchema.index(
  { tenantId: 1, createRequestId: 1 },
  { unique: true, partialFilterExpression: { createRequestId: { $exists: true, $type: 'string' } } }
);

// Ledger optimization index (Partial index covering non-cancelled invoices; MongoDB supports $in in partialFilterExpression)
invoiceSchema.index(
  { tenantId: 1, 'customer._id': 1, invoiceDate: -1 },
  { partialFilterExpression: { status: { $in: ['Created', 'Printed'] } } }
);

// Multi-store & Cash Register indexes
invoiceSchema.index({ tenantId: 1, storeId: 1, createdAt: -1 });
invoiceSchema.index({ tenantId: 1, registerId: 1, createdAt: -1 });
invoiceSchema.index({ tenantId: 1, storeId: 1, registerId: 1, createdAt: -1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
