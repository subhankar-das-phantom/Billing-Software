const mongoose = require('mongoose');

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
    ref: 'Batch'
  },
  batchNo: String,
  productName: {
    type: String,
    required: true
  },
  quantityReturned: {
    type: Number,
    required: true,
    min: 1
  },
  rate: {
    type: Number,
    required: true,
    min: 0
  },
  gstPercent: {
    type: Number,
    required: true
  },
  // Calculated fields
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

const creditNoteSchema = new mongoose.Schema({
  tenantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    required: true,
    index: true
  },
  creditNoteNumber: {
    type: String,
    required: true
  },
  invoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Invoice',
    required: true
  },
  // Snapshot of invoice number for display
  invoiceNumber: {
    type: String,
    required: true
  },
  // Customer snapshot
  customer: {
    _id: mongoose.Schema.Types.ObjectId,
    customerName: String,
    phone: String,
    gstin: String
  },
  // Distributor/Firm snapshot
  distributor: {
    firmName: String,
    firmAddress: String,
    firmGSTIN: String,
    firmDL: String
  },
  items: [creditNoteItemSchema],
  isIGST: {
    type: Boolean,
    default: false
  },
  // Credit note totals
  totals: {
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
    }
  },
  reason: {
    type: String,
    trim: true,
    default: ''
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
creditNoteSchema.index({ tenantId: 1, customer: 1 });
creditNoteSchema.index({ tenantId: 1, creditNoteNumber: 1 }, { unique: true });
creditNoteSchema.index({ tenantId: 1, createdAt: -1 });
creditNoteSchema.index({ invoiceId: 1 });
creditNoteSchema.index({ tenantId: 1, invoiceId: 1 });
creditNoteSchema.index({ 'customer._id': 1 });
creditNoteSchema.index({ 'customer._id': 1, createdAt: 1 });
creditNoteSchema.index({ 'customer._id': 1, createdAt: -1 });
creditNoteSchema.index({ createdAt: -1 });
// Ledger optimization index
creditNoteSchema.index({ tenantId: 1, 'customer._id': 1, createdAt: -1 });

module.exports = mongoose.model('CreditNote', creditNoteSchema);
