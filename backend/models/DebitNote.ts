import mongoose, { Document, Model, Schema } from 'mongoose';

export const DEBIT_NOTE_NUMBER_UNIQUE_INDEX = 'uniq_dn_tenant_number';
export const DEBIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX = 'uniq_dn_tenant_create_req_id';

export type DebitType = 'PURCHASE_RETURN' | 'PRICE_ADJUSTMENT';
export type DebitNoteStatus = 'ISSUED' | 'CANCELLED';
export type DebitNoteReasonCategory =
  | 'DAMAGED'
  | 'EXPIRED'
  | 'WRONG_ITEM'
  | 'EXCESS_STOCK'
  | 'QUALITY_ISSUE'
  | 'SHORT_SUPPLY'
  | 'OTHER';
export type FreeUnitTaxTreatment =
  | 'NONE'
  | 'NO_GST_RATE_ON_ORIGINAL_LINE'
  | 'PROPORTIONAL_ITC_REVIEW_REQUIRED';
export type ReturnAllocationMode =
  | 'FREE'
  | 'ORIGINAL_BATCH'
  | 'MANUAL'
  | 'FEFO_UNBATCHED_ORIGIN';
export type RestorationStrategy =
  | 'ORIGINAL_BATCH'
  | 'MATCHING_ACTIVE_BATCH'
  | 'NEW_RESTORATION_BATCH'
  | 'FREE_STOCK';
export type SupplierAcceptanceStatus = 'PENDING' | 'ACCEPTED' | 'DISPUTED';
export type GstReconciliationStatus = 'PENDING_SUPPLIER_CN' | 'MATCHED' | 'NOT_APPLICABLE';

export interface IStockDeductionSlice {
  representationAtDeduction: 'BATCH' | 'FREE';
  batchId: mongoose.Types.ObjectId | null;
  batchNo: string | null;
  expiryDate: Date | null;
  rate: number;
  mrp: number;
  gstPercent: number;
  quantity: number;
  stockMovementId: mongoose.Types.ObjectId;
}

export interface IStockRestorationSlice {
  representationAtRestoration: 'BATCH' | 'FREE';
  restoredBatchId: mongoose.Types.ObjectId | null;
  restoredBatchNo: string | null;
  quantity: number;
  restoredAt: Date;
  restorationStrategy: RestorationStrategy;
  sourceMovementId: mongoose.Types.ObjectId;
  reversalStockMovementId: mongoose.Types.ObjectId;
}

export interface IReconciliationAuditEntry {
  field: 'supplierAcceptanceStatus' | 'gstReconciliationStatus';
  previousStatus: string;
  newStatus: string;
  referenceNumber?: string;
  referenceDate?: Date | null;
  notes?: string;
  isCorrection: boolean;
  changedBy: {
    user: mongoose.Types.ObjectId;
    userModel: 'Admin' | 'Employee';
  };
  changedAt: Date;
}

export interface IDebitNoteItem {
  purchaseItemId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  hsnCode?: string;
  quantityReturned: number;
  freeQuantityReturned: number;
  physicalQuantityReturned: number;
  purchaseRate: number;
  discount: number;
  gstPercent: number;
  subtotalAmount: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  freeUnitTaxTreatment: FreeUnitTaxTreatment;
  allocationMode: ReturnAllocationMode;
  isBatchSubstituted: boolean;
  substitutionReason?: string;
  stockDeductions: IStockDeductionSlice[];
  stockRestorations: IStockRestorationSlice[];
}

export interface IDebitNote extends Document {
  tenantId: mongoose.Types.ObjectId;
  debitNoteNumber: string;
  financialYear: string;
  debitNoteDate: Date;
  debitType: DebitType;
  affectsInventory: boolean;
  purchaseId: mongoose.Types.ObjectId;
  purchaseNumber: string;
  supplierInvoiceNumber?: string;
  supplierId: mongoose.Types.ObjectId;
  supplier: {
    _id: mongoose.Types.ObjectId;
    name: string;
    phone?: string;
    gstin?: string;
    address?: string;
    state?: string;
  };
  buyer?: {
    firmName?: string;
    firmAddress?: string;
    firmPhone?: string;
    firmGSTIN?: string;
    firmDL?: string;
  };
  items: IDebitNoteItem[];
  isIGST: boolean;
  totals: {
    subtotal: number;
    totalDiscount: number;
    totalTaxable: number;
    totalGST: number;
    totalCGST: number;
    totalSGST: number;
    totalIGST: number;
    netTotal: number;
  };
  hasFreeUnitGstReview: boolean;
  supplierAcceptanceStatus: SupplierAcceptanceStatus;
  supplierAcceptedAt?: Date | null;
  gstReconciliationStatus: GstReconciliationStatus;
  supplierCreditNoteNumber?: string;
  supplierCreditNoteDate?: Date | null;
  reconciliationVersion: number;
  reconciliationAuditLog: IReconciliationAuditEntry[];
  reasonCategory: DebitNoteReasonCategory;
  reason: string;
  status: DebitNoteStatus;
  createRequestId?: string;
  requestFingerprint?: string;
  createdBy: {
    user: mongoose.Types.ObjectId;
    userModel: 'Admin' | 'Employee';
  };
  cancelledBy?: {
    user: mongoose.Types.ObjectId;
    userModel: 'Admin' | 'Employee';
  };
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const stockDeductionSliceSchema = new Schema<IStockDeductionSlice>(
  {
    representationAtDeduction: {
      type: String,
      enum: ['BATCH', 'FREE'],
      required: true
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      default: null
    },
    batchNo: {
      type: String,
      default: null
    },
    expiryDate: {
      type: Date,
      default: null
    },
    rate: {
      type: Number,
      default: 0,
      min: 0
    },
    mrp: {
      type: Number,
      default: 0,
      min: 0
    },
    gstPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    stockMovementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      required: true
    }
  },
  { _id: false }
);

const stockRestorationSliceSchema = new Schema<IStockRestorationSlice>(
  {
    representationAtRestoration: {
      type: String,
      enum: ['BATCH', 'FREE'],
      required: true
    },
    restoredBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      default: null
    },
    restoredBatchNo: {
      type: String,
      default: null
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    restoredAt: {
      type: Date,
      required: true
    },
    restorationStrategy: {
      type: String,
      enum: ['ORIGINAL_BATCH', 'MATCHING_ACTIVE_BATCH', 'NEW_RESTORATION_BATCH', 'FREE_STOCK'],
      required: true
    },
    sourceMovementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      required: true
    },
    reversalStockMovementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      required: true
    }
  },
  { _id: false }
);

const reconciliationAuditEntrySchema = new Schema<IReconciliationAuditEntry>(
  {
    field: {
      type: String,
      enum: ['supplierAcceptanceStatus', 'gstReconciliationStatus'],
      required: true
    },
    previousStatus: {
      type: String,
      required: true
    },
    newStatus: {
      type: String,
      required: true
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: ''
    },
    referenceDate: {
      type: Date,
      default: null
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    },
    isCorrection: {
      type: Boolean,
      default: false
    },
    changedBy: {
      user: {
        type: Schema.Types.ObjectId,
        refPath: 'reconciliationAuditLog.changedBy.userModel',
        required: true
      },
      userModel: {
        type: String,
        enum: ['Admin', 'Employee'],
        required: true
      }
    },
    changedAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  { _id: false }
);

const debitNoteItemSchema = new Schema<IDebitNoteItem>(
  {
    purchaseItemId: {
      type: Schema.Types.ObjectId,
      required: true
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true
    },
    productName: {
      type: String,
      required: true,
      trim: true
    },
    hsnCode: {
      type: String,
      trim: true,
      default: ''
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
      required: true,
      min: 1
    },
    purchaseRate: {
      type: Number,
      required: true,
      min: 0
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    gstPercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    subtotalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    discountAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    taxableAmount: {
      type: Number,
      required: true,
      min: 0
    },
    gstAmount: {
      type: Number,
      required: true,
      min: 0
    },
    cgstAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    sgstAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    igstAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    freeUnitTaxTreatment: {
      type: String,
      enum: ['NONE', 'NO_GST_RATE_ON_ORIGINAL_LINE', 'PROPORTIONAL_ITC_REVIEW_REQUIRED'],
      default: 'NONE',
      required: true
    },
    allocationMode: {
      type: String,
      enum: ['FREE', 'ORIGINAL_BATCH', 'MANUAL', 'FEFO_UNBATCHED_ORIGIN'],
      required: true
    },
    isBatchSubstituted: {
      type: Boolean,
      default: false
    },
    substitutionReason: {
      type: String,
      trim: true,
      maxlength: 300
    },
    stockDeductions: {
      type: [stockDeductionSliceSchema],
      default: []
    },
    stockRestorations: {
      type: [stockRestorationSliceSchema],
      default: []
    }
  }
);

const debitNoteSchema = new Schema<IDebitNote>(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true
    },
    debitNoteNumber: {
      type: String,
      required: true,
      trim: true
    },
    financialYear: {
      type: String,
      required: true,
      trim: true
    },
    debitNoteDate: {
      type: Date,
      required: true,
      default: Date.now
    },
    debitType: {
      type: String,
      enum: ['PURCHASE_RETURN', 'PRICE_ADJUSTMENT'],
      default: 'PURCHASE_RETURN',
      required: true
    },
    affectsInventory: {
      type: Boolean,
      default: true,
      required: true
    },
    purchaseId: {
      type: Schema.Types.ObjectId,
      ref: 'Purchase',
      required: true
    },
    purchaseNumber: {
      type: String,
      required: true,
      trim: true
    },
    supplierInvoiceNumber: {
      type: String,
      trim: true,
      default: ''
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true
    },
    supplier: {
      _id: {
        type: Schema.Types.ObjectId,
        required: true
      },
      name: {
        type: String,
        required: true,
        trim: true
      },
      phone: {
        type: String,
        trim: true,
        default: ''
      },
      gstin: {
        type: String,
        trim: true,
        default: ''
      },
      address: {
        type: String,
        trim: true,
        default: ''
      },
      state: {
        type: String,
        trim: true,
        default: ''
      }
    },
    buyer: {
      firmName: { type: String, trim: true, default: '' },
      firmAddress: { type: String, trim: true, default: '' },
      firmPhone: { type: String, trim: true, default: '' },
      firmGSTIN: { type: String, trim: true, default: '' },
      firmDL: { type: String, trim: true, default: '' }
    },
    items: {
      type: [debitNoteItemSchema],
      required: true
    },
    isIGST: {
      type: Boolean,
      default: false
    },
    totals: {
      subtotal: { type: Number, required: true, min: 0 },
      totalDiscount: { type: Number, required: true, default: 0, min: 0 },
      totalTaxable: { type: Number, required: true, min: 0 },
      totalGST: { type: Number, required: true, min: 0 },
      totalCGST: { type: Number, required: true, default: 0, min: 0 },
      totalSGST: { type: Number, required: true, default: 0, min: 0 },
      totalIGST: { type: Number, required: true, default: 0, min: 0 },
      netTotal: { type: Number, required: true, min: 0 }
    },
    hasFreeUnitGstReview: {
      type: Boolean,
      default: false
    },
    supplierAcceptanceStatus: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'DISPUTED'],
      default: 'PENDING',
      required: true
    },
    supplierAcceptedAt: {
      type: Date,
      default: null
    },
    gstReconciliationStatus: {
      type: String,
      enum: ['PENDING_SUPPLIER_CN', 'MATCHED', 'NOT_APPLICABLE'],
      default: 'NOT_APPLICABLE',
      required: true
    },
    supplierCreditNoteNumber: {
      type: String,
      trim: true,
      default: ''
    },
    supplierCreditNoteDate: {
      type: Date,
      default: null
    },
    reconciliationVersion: {
      type: Number,
      default: 0,
      min: 0
    },
    reconciliationAuditLog: {
      type: [reconciliationAuditEntrySchema],
      default: []
    },
    reasonCategory: {
      type: String,
      enum: ['DAMAGED', 'EXPIRED', 'WRONG_ITEM', 'EXCESS_STOCK', 'QUALITY_ISSUE', 'SHORT_SUPPLY', 'OTHER'],
      default: 'OTHER',
      required: true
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
      default: 'ISSUED',
      required: true
    },
    createRequestId: {
      type: String,
      trim: true,
      maxlength: 120
    },
    requestFingerprint: {
      type: String,
      trim: true,
      maxlength: 128
    },
    createdBy: {
      user: {
        type: Schema.Types.ObjectId,
        refPath: 'createdBy.userModel',
        required: true
      },
      userModel: {
        type: String,
        enum: ['Admin', 'Employee'],
        required: true
      }
    },
    cancelledBy: {
      user: {
        type: Schema.Types.ObjectId,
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
  },
  {
    timestamps: true
  }
);

// Safeguard B: Enforce append-only reconciliationAuditLog at the Mongoose update layer.
// Reject any update operator or pipeline stage attempting to overwrite, remove, or edit historical audit entries.
function guardAppendOnlyAuditLog(this: any) {
  const update = this.getUpdate();
  if (!update) return;

  if (Array.isArray(update)) {
    for (const stage of update) {
      if (!stage || typeof stage !== 'object') continue;
      for (const opObj of Object.values(stage)) {
        if (opObj && typeof opObj === 'object') {
          for (const key of Object.keys(opObj as Record<string, unknown>)) {
            if (key === 'reconciliationAuditLog' || key.startsWith('reconciliationAuditLog.')) {
              throw new Error('Forbidden pipeline mutation on append-only field reconciliationAuditLog');
            }
          }
        }
      }
    }
    return;
  }

  const forbiddenOps = [
    '$set',
    '$unset',
    '$pull',
    '$pullAll',
    '$pop',
    '$setOnInsert',
    '$rename',
    '$addToSet',
    '$bit',
    '$min',
    '$max',
    '$mul',
    '$inc'
  ];
  for (const op of forbiddenOps) {
    const opObj = update[op];
    if (opObj && typeof opObj === 'object') {
      for (const [key, val] of Object.entries(opObj)) {
        if (
          key === 'reconciliationAuditLog' ||
          key.startsWith('reconciliationAuditLog.') ||
          (op === '$rename' &&
            typeof val === 'string' &&
            (val === 'reconciliationAuditLog' || val.startsWith('reconciliationAuditLog.')))
        ) {
          throw new Error(
            `Forbidden mutation on append-only field reconciliationAuditLog via ${op}`
          );
        }
      }
    }
  }

  // Strictly validate $push: only pure append to reconciliationAuditLog is allowed.
  // Reject $slice (array wipe/truncation), $position (history injection), $sort, or nested dot-path pushes.
  if (update.$push && typeof update.$push === 'object') {
    for (const [key, pushSpec] of Object.entries(update.$push)) {
      if (key.startsWith('reconciliationAuditLog.')) {
        throw new Error('Forbidden nested $push mutation on append-only field reconciliationAuditLog');
      }
      if (key === 'reconciliationAuditLog' && pushSpec && typeof pushSpec === 'object') {
        const specObj = pushSpec as Record<string, unknown>;
        if (
          Object.prototype.hasOwnProperty.call(specObj, '$slice') ||
          Object.prototype.hasOwnProperty.call(specObj, '$position') ||
          Object.prototype.hasOwnProperty.call(specObj, '$sort')
        ) {
          throw new Error(
            'Forbidden $push modifier ($slice/$position/$sort) on append-only field reconciliationAuditLog'
          );
        }
      }
    }
  }

  // Also guard top-level replacement fields if someone passes { reconciliationAuditLog: [...] }
  for (const key of Object.keys(update)) {
    if (key === 'reconciliationAuditLog' || key.startsWith('reconciliationAuditLog.')) {
      throw new Error('Forbidden direct replacement of append-only field reconciliationAuditLog');
    }
  }
}

// Guard doc.save() against overwriting or modifying reconciliationAuditLog on existing documents
debitNoteSchema.pre('save', function () {
  if (!this.isNew && this.isModified('reconciliationAuditLog')) {
    throw new Error(
      'Forbidden save() mutation on append-only field reconciliationAuditLog; use atomic $push via updateDebitNoteReconciliation'
    );
  }
});

debitNoteSchema.pre('updateOne', guardAppendOnlyAuditLog);
debitNoteSchema.pre('findOneAndUpdate', guardAppendOnlyAuditLog);
debitNoteSchema.pre('updateMany', guardAppendOnlyAuditLog);
debitNoteSchema.pre('replaceOne', () => {
  throw new Error('Forbidden replaceOne on DebitNote document with append-only audit log');
});
debitNoteSchema.pre('findOneAndReplace', () => {
  throw new Error('Forbidden findOneAndReplace on DebitNote document with append-only audit log');
});

// ESR Compound Indexes (all list/export queries sort by { debitNoteDate: -1, _id: -1 })
debitNoteSchema.index(
  { tenantId: 1, debitNoteNumber: 1 },
  { unique: true, name: DEBIT_NOTE_NUMBER_UNIQUE_INDEX }
);
debitNoteSchema.index(
  { tenantId: 1, createRequestId: 1 },
  {
    unique: true,
    name: DEBIT_NOTE_CREATE_REQUEST_UNIQUE_INDEX,
    partialFilterExpression: { createRequestId: { $exists: true, $type: 'string' } }
  }
);
debitNoteSchema.index({ tenantId: 1, debitNoteDate: -1, _id: -1 });
debitNoteSchema.index({ tenantId: 1, status: 1, debitNoteDate: -1, _id: -1 });
debitNoteSchema.index({ tenantId: 1, purchaseId: 1, status: 1 });
debitNoteSchema.index({ tenantId: 1, supplierId: 1, debitNoteDate: -1, _id: -1 });
debitNoteSchema.index({ tenantId: 1, supplierId: 1, status: 1, debitNoteDate: -1 });
debitNoteSchema.index({ tenantId: 1, reasonCategory: 1, debitNoteDate: -1, _id: -1 });
debitNoteSchema.index({ tenantId: 1, purchaseNumber: 1 });
debitNoteSchema.index({ tenantId: 1, supplierInvoiceNumber: 1 });

const DebitNote: Model<IDebitNote> = mongoose.model<IDebitNote>('DebitNote', debitNoteSchema);

export default DebitNote;
