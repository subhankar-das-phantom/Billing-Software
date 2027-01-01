const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const adminSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, 'Please add an email'],
    unique: true,
    lowercase: true,
    match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please add a valid email']
  },
  password: {
    type: String,
    required: [true, 'Please add a password'],
    minlength: [8, 'Password must be at least 8 characters'],
    select: false
  },
  firmName: {
    type: String,
    default: 'Bharat Enterprise'
  },
  normalizedFirmName: {
    type: String,
    lowercase: true,
    trim: true,
    default: function() {
      return (this.firmName || '').toLowerCase().trim();
    }
  },
  firmAddress: {
    type: String,
    default: ''
  },
  firmPhone: {
    type: String,
    default: ''
  },
  firmGSTIN: {
    type: String,
    default: ''
  },
  firmDL: {
    type: String,
    default: ''
  },
  lastLogin: {
    type: Date
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isSuperAdmin: {
    type: Boolean,
    default: false
  },
  tokenVersion: {
    type: Number,
    default: 0
  },
  preferences: {
    themeMode: {
      type: String,
      enum: ['dark', 'light', 'system'],
      default: 'dark'
    },
    showCalculator: {
      type: Boolean,
      default: true
    },
    enableBatchTracking: {
      type: Boolean,
      default: false
    },
    mobileCardDensity: {
      type: String,
      enum: ['compact', 'expanded'],
      default: 'compact'
    },
    invoiceColumns: {
      type: [String],
      default: ['qty', 'free', 'productName', 'hsn', 'batchNo', 'expiry', 'mrp', 'rate', 'disc', 'net', 'gst', 'amount']
    },
    allowPublicInvoicePrint: {
      type: Boolean,
      default: false
    },
    showA5CapacityWarning: {
      type: Boolean,
      default: true
    },
    documentPrintFormats: {
      invoice: {
        type: String,
        enum: ['A4', 'A5', 'THERMAL_80', 'THERMAL_58'],
        default: 'A4'
      },
      creditNote: {
        type: String,
        enum: ['A4', 'A5', 'THERMAL_80', 'THERMAL_58'],
        default: 'A4'
      },
      debitNote: {
        type: String,
        enum: ['A4', 'A5', 'THERMAL_80', 'THERMAL_58'],
        default: 'A4'
      },
      paymentReceipt: {
        type: String,
        enum: ['A4', 'A5', 'THERMAL_80', 'THERMAL_58'],
        default: 'A4'
      },
      customerLedger: {
        type: String,
        enum: ['A4', 'A5'],
        default: 'A4'
      },
      supplierLedger: {
        type: String,
        enum: ['A4', 'A5'],
        default: 'A4'
      },
      dailyCloseout: {
        type: String,
        enum: ['A4', 'A5'],
        default: 'A4'
      }
    }
  },
  paymentInformation: {
    enabled: { type: Boolean, default: false },
    upiId: { type: String, trim: true },
    accountNumber: { type: String, trim: true },
    ifscCode: { type: String, uppercase: true, trim: true }
  }
}, {
  timestamps: true
});

// Normalize firm name before save
adminSchema.pre('save', function() {
  if (this.isModified('firmName') || !this.normalizedFirmName) {
    this.normalizedFirmName = (this.firmName || '').toLowerCase().trim();
  }
});

// Encrypt password before save
adminSchema.pre('save', async function() {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Match password
adminSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Keyset pagination & performance indexes
adminSchema.index({ normalizedFirmName: 1, _id: 1 });
adminSchema.index({ isActive: 1, createdAt: -1, _id: -1 });
adminSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model('Admin', adminSchema);
