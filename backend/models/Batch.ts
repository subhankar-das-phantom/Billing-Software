import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IBatch extends Document {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  storeId?: string | null;
  branchId?: string | null;
  warehouseLocation?: string | null;
  batchNo: string | null;
  expiryDate: Date | null;
  rate: number;
  mrp: number;
  gstPercent: number;
  initialQty: number;
  remainingQty: number;
  isActive: boolean;
  createdBy: {
    user: mongoose.Types.ObjectId;
    userModel: 'Admin' | 'Employee';
  };
  createdAt: Date;
  updatedAt: Date;
}

const batchSchema = new Schema<IBatch>(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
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
    warehouseLocation: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    batchNo: {
      type: String,
      trim: true,
      default: 'UNNAMED'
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
      required: true,
      min: 0
    },
    gstPercent: {
      type: Number,
      required: true,
      enum: [0, 5, 12, 18, 28],
      default: 12
    },
    initialQty: {
      type: Number,
      default: 0,
      min: 0
    },
    remainingQty: {
      type: Number,
      default: 0,
      min: 0
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      user: {
        type: Schema.Types.ObjectId,
        refPath: 'createdBy.userModel'
      },
      userModel: {
        type: String,
        enum: ['Admin', 'Employee']
      }
    }
  },
  {
    timestamps: true
  }
);

// Tenant-safe ESR compound indexes
batchSchema.index(
  { tenantId: 1, productId: 1, isActive: 1, expiryDate: 1, createdAt: 1, _id: 1 },
  {
    name: 'idx_batch_fefo_active_partial',
    partialFilterExpression: { isActive: true, remainingQty: { $gt: 0 } }
  }
);
batchSchema.index(
  { tenantId: 1, productId: 1, isActive: 1, batchNo: 1, expiryDate: 1, createdAt: 1, _id: 1 },
  { name: 'idx_batch_restore_identity' }
);
batchSchema.index({ tenantId: 1, batchNo: 1 });
batchSchema.index({ tenantId: 1, storeId: 1, productId: 1, remainingQty: 1 });
batchSchema.index({ tenantId: 1, branchId: 1, productId: 1 });
batchSchema.index({ tenantId: 1, warehouseLocation: 1 });

const Batch: Model<IBatch> = mongoose.model<IBatch>('Batch', batchSchema);
export default Batch;
