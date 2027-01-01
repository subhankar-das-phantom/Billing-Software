import mongoose, { ClientSession, Document, Model, Schema } from 'mongoose';
import { getIndianFinancialYear } from '../utils/paiseMath';

export type SequenceDocumentType = 'DEBIT_NOTE' | 'PURCHASE' | 'CREDIT_NOTE';

export const DOCUMENT_SEQUENCE_UNIQUE_INDEX = 'uniq_doc_seq_tenant_type_fy';

export interface IDocumentSequence extends Document {
  tenantId: mongoose.Types.ObjectId;
  documentType: SequenceDocumentType;
  financialYear: string;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

const documentSequenceSchema = new Schema<IDocumentSequence>(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Admin',
      required: true
    },
    documentType: {
      type: String,
      enum: ['DEBIT_NOTE', 'PURCHASE', 'CREDIT_NOTE'],
      required: true
    },
    financialYear: {
      type: String,
      required: true,
      trim: true
    },
    sequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true
  }
);

documentSequenceSchema.index(
  { tenantId: 1, documentType: 1, financialYear: 1 },
  { unique: true, name: DOCUMENT_SEQUENCE_UNIQUE_INDEX }
);

const DocumentSequence: Model<IDocumentSequence> = mongoose.model<IDocumentSequence>(
  'DocumentSequence',
  documentSequenceSchema
);

export interface AllocateDocumentNumberParams {
  tenantId: mongoose.Types.ObjectId | string;
  documentType: SequenceDocumentType;
  date: Date;
  prefix: string;
  session: ClientSession;
}

export interface AllocatedDocumentNumber {
  documentNumber: string;
  financialYear: string;
  sequence: number;
}

/**
 * Atomically allocates the next tenant-scoped, Indian Financial-Year-scoped document number
 * strictly inside the caller's active MongoDB transaction session.
 *
 * Because this runs inside the transaction:
 * - If the enclosing transaction aborts, the sequence increment rolls back cleanly (zero sequence gaps).
 * - Concurrent first-in-FY upserts on a brand-new (tenantId, documentType, financialYear) may raise
 *   E11000 on `uniq_doc_seq_tenant_type_fy`; callers must end the aborted session and retry in a
 *   fresh session & transaction.
 */
export async function allocateNextDocumentNumber(
  params: AllocateDocumentNumberParams
): Promise<AllocatedDocumentNumber> {
  const { tenantId, documentType, date, prefix, session } = params;
  const tenantObjectId =
    typeof tenantId === 'string' ? new mongoose.Types.ObjectId(tenantId) : tenantId;
  const financialYear = getIndianFinancialYear(date);

  const counterDoc = await DocumentSequence.findOneAndUpdate(
    {
      tenantId: tenantObjectId,
      documentType,
      financialYear
    },
    {
      $inc: { sequence: 1 }
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
      session
    }
  );

  if (!counterDoc || !Number.isInteger(counterDoc.sequence) || counterDoc.sequence < 1) {
    throw new Error('Failed to allocate document sequence number');
  }

  const paddedSeq = String(counterDoc.sequence).padStart(4, '0');
  const documentNumber = `${prefix}-${financialYear}-${paddedSeq}`;

  return {
    documentNumber,
    financialYear,
    sequence: counterDoc.sequence
  };
}

export default DocumentSequence;
