import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useSubscription } from '../../contexts/SubscriptionContext';
import { 
  Settings, 
  Building2, 
  MapPin, 
  Phone, 
  FileText, 
  Lock, 
  Save, 
  Loader2,
  CheckCircle,
  Eye,
  EyeOff,
  User,
  Calculator,
  Shield,
  Palette,
  Bell,
  ChevronRight,
  CreditCard,
  Crown,
  Sun,
  Moon,
  Monitor,
  Smartphone,
  Maximize2,
  Minimize2,
  Printer,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { authService } from '../../services/auth/authService';
import { useMotionConfig } from '../../hooks';
import SettingsPageSkeleton from './SettingsPageSkeleton';
import { 
  PRINT_FORMATS, 
  DOCUMENT_TYPES, 
  DOCUMENT_CAPABILITY_MATRIX, 
  FORMAT_METADATA 
} from '../../features/documentPrinting/formats/documentPrintFormats';

const DOCUMENT_CONFIG_LIST = [
  {
    id: DOCUMENT_TYPES.INVOICE,
    label: 'Sales Invoices',
    desc: 'Tax invoices, bills, and multi-copy prints',
    icon: FileText
  },
  {
    id: DOCUMENT_TYPES.CREDIT_NOTE,
    label: 'Credit Notes',
    desc: 'Sales returns & credit adjustments',
    icon: FileText
  },
  {
    id: DOCUMENT_TYPES.DEBIT_NOTE,
    label: 'Debit Notes',
    desc: 'Purchase return commercial vouchers',
    icon: RotateCcw
  },
  {
    id: DOCUMENT_TYPES.PAYMENT_RECEIPT,
    label: 'Payment Receipts',
    desc: 'Customer payments & collection vouchers',
    icon: CreditCard
  },
  {
    id: DOCUMENT_TYPES.CUSTOMER_LEDGER,
    label: 'Customer Ledger',
    desc: 'Customer transaction statement & account ledger',
    icon: Building2
  },
  {
    id: DOCUMENT_TYPES.SUPPLIER_LEDGER,
    label: 'Supplier Ledger',
    desc: 'Supplier purchase & payment statement',
    icon: Building2
  },
  {
    id: DOCUMENT_TYPES.DAILY_CLOSEOUT,
    label: 'Daily Closeout',
    desc: 'Daily register audit & collection summary',
    icon: Calculator
  }
];

export default function SettingsPage() {
  const { user, userRole, isAdmin, admin, updateAdmin, updateUserPreferences } = useAuth();
  const { themeMode: activeThemeMode, setThemeMode } = useTheme();
  const { success: showSuccess, error: showError } = useToast();
  const { subscription, isExpired, isGrace, isTrial, planName, daysRemaining } = useSubscription();
  const motionConfig = useMotionConfig();

  const isUserAdmin = Boolean(
    isAdmin ||
    userRole === 'admin' ||
    user?.role === 'admin' ||
    Boolean(admin) ||
    Boolean(user?.firmName && !user?.createdByAdmin)
  );

  const [activeTab, setActiveTab] = useState(isUserAdmin ? 'general' : 'preferences');
  const [loading, setLoading] = useState(!user && !admin);

  useEffect(() => {
    if (user) {
      setLoading(false);
    }
  }, [user]);

  // Profile form state (Admin only)
  const [profile, setProfile] = useState({
    firmName: '',
    firmAddress: '',
    firmPhone: '',
    firmGSTIN: '',
    firmDL: '',
    paymentInformation: {
      enabled: false,
      upiId: '',
      accountNumber: '',
      ifscCode: ''
    }
  });
  const [profileLoading, setProfileLoading] = useState(false);

  // Preferences form state
  const [preferences, setPreferences] = useState({
    themeMode: 'dark',
    showCalculator: true,
    enableBatchTracking: false,
    allowPublicInvoicePrint: false,
    showA5CapacityWarning: true,
    mobileCardDensity: typeof window !== 'undefined' ? (localStorage.getItem('bharat_mobile_card_density') || 'compact') : 'compact',
    documentPrintFormats: {
      invoice: 'A4',
      creditNote: 'A4',
      debitNote: 'A4',
      paymentReceipt: 'A4',
      customerLedger: 'A4',
      supplierLedger: 'A4',
      dailyCloseout: 'A4'
    }
  });
  const [preferencesLoading, setPreferencesLoading] = useState(false);

  // Password form state
  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Load user data into form
  useEffect(() => {
    const entity = user || admin;
    if (isUserAdmin && entity) {
      setProfile({
        firmName: entity.firmName || '',
        firmAddress: entity.firmAddress || '',
        firmPhone: entity.firmPhone || '',
        firmGSTIN: entity.firmGSTIN || '',
        firmDL: entity.firmDL || '',
        paymentInformation: {
          enabled: entity.paymentInformation?.enabled || false,
          upiId: entity.paymentInformation?.upiId || '',
          accountNumber: entity.paymentInformation?.accountNumber || '',
          ifscCode: entity.paymentInformation?.ifscCode || ''
        }
      });
    }
    const currentPrefs = user?.preferences || admin?.preferences;
    if (currentPrefs) {
      setPreferences({
        themeMode: currentPrefs.themeMode || activeThemeMode || 'dark',
        showCalculator: currentPrefs.showCalculator !== false,
        enableBatchTracking: currentPrefs.enableBatchTracking === true,
        allowPublicInvoicePrint: currentPrefs.allowPublicInvoicePrint === true,
        showA5CapacityWarning: currentPrefs.showA5CapacityWarning !== false,
        mobileCardDensity: currentPrefs.mobileCardDensity || 'compact',
        documentPrintFormats: {
          invoice: currentPrefs.documentPrintFormats?.invoice || 'A4',
          creditNote: currentPrefs.documentPrintFormats?.creditNote || 'A4',
          debitNote: currentPrefs.documentPrintFormats?.debitNote || 'A4',
          paymentReceipt: currentPrefs.documentPrintFormats?.paymentReceipt || 'A4',
          customerLedger: currentPrefs.documentPrintFormats?.customerLedger || 'A4',
          supplierLedger: currentPrefs.documentPrintFormats?.supplierLedger || 'A4',
          dailyCloseout: currentPrefs.documentPrintFormats?.dailyCloseout || 'A4'
        }
      });
    }
  }, [user, admin, isUserAdmin, activeThemeMode]);

  // Handlers
  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!isUserAdmin) return;
    
    setProfileLoading(true);
    const submitData = {
      ...profile,
      paymentInformation: {
        enabled: profile.paymentInformation.enabled,
        upiId: profile.paymentInformation.upiId.trim(),
        accountNumber: profile.paymentInformation.accountNumber.trim(),
        ifscCode: profile.paymentInformation.ifscCode.trim().toUpperCase()
      }
    };
    
    try {
      const result = await authService.updateProfile(submitData);
      if (result.success) {
        updateAdmin(result.admin);
        showSuccess('Business details updated successfully!');
      }
    } catch (err) {
      showError(err.message || 'Failed to update business details');
    } finally {
      setProfileLoading(false);
    }
  };

  const handleToggleCalculator = async () => {
    const newShowCalculator = !preferences.showCalculator;
    setPreferences({ ...preferences, showCalculator: newShowCalculator });
    setPreferencesLoading(true);
    
    try {
      const result = await authService.updatePreferences({ showCalculator: newShowCalculator });
      if (result.success) {
        updateUserPreferences({ showCalculator: newShowCalculator });
        showSuccess(`Calculator widget is now ${newShowCalculator ? 'visible' : 'hidden'}`);
      }
    } catch (err) {
      // Revert if failed
      setPreferences({ ...preferences, showCalculator: !newShowCalculator });
      showError(err.message || 'Failed to update preferences');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleToggleBatchTracking = async () => {
    if (!isUserAdmin) return;
    const newEnableBatchTracking = !preferences.enableBatchTracking;
    setPreferences(prev => ({ ...prev, enableBatchTracking: newEnableBatchTracking }));
    setPreferencesLoading(true);
    
    try {
      const result = await authService.updatePreferences({ enableBatchTracking: newEnableBatchTracking });
      if (result.success) {
        updateUserPreferences({ enableBatchTracking: newEnableBatchTracking });
        showSuccess(`Batch & FIFO Tracking is now ${newEnableBatchTracking ? 'enabled' : 'disabled'}`);
      }
    } catch (err) {
      setPreferences(prev => ({ ...prev, enableBatchTracking: !newEnableBatchTracking }));
      showError(err.message || 'Failed to update preferences');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleTogglePublicPrint = async () => {
    if (!isUserAdmin) return;
    const newAllowPublicPrint = !preferences.allowPublicInvoicePrint;
    setPreferences(prev => ({ ...prev, allowPublicInvoicePrint: newAllowPublicPrint }));
    setPreferencesLoading(true);
    
    try {
      const result = await authService.updatePreferences({ allowPublicInvoicePrint: newAllowPublicPrint });
      if (result.success) {
        updateUserPreferences({ allowPublicInvoicePrint: newAllowPublicPrint });
        showSuccess(`Customer public invoice printing is now ${newAllowPublicPrint ? 'enabled' : 'disabled'}`);
      }
    } catch (err) {
      setPreferences(prev => ({ ...prev, allowPublicInvoicePrint: !newAllowPublicPrint }));
      showError(err.message || 'Failed to update preferences');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleToggleA5CapacityWarning = async () => {
    const newA5Warning = preferences.showA5CapacityWarning === false;
    setPreferences(prev => ({ ...prev, showA5CapacityWarning: newA5Warning }));
    setPreferencesLoading(true);
    
    try {
      const result = await authService.updatePreferences({ showA5CapacityWarning: newA5Warning });
      if (result.success) {
        updateUserPreferences({ showA5CapacityWarning: newA5Warning });
        showSuccess(`A5 capacity warning is now ${newA5Warning ? 'enabled' : 'disabled'}`);
      }
    } catch (err) {
      setPreferences(prev => ({ ...prev, showA5CapacityWarning: !newA5Warning }));
      showError(err.message || 'Failed to update preferences');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleSelectThemeMode = async (mode) => {
    if (mode === preferences.themeMode && mode === activeThemeMode) return;
    const prevMode = preferences.themeMode;
    setPreferences(prev => ({ ...prev, themeMode: mode }));
    setThemeMode(mode);
    setPreferencesLoading(true);

    try {
      const result = await authService.updatePreferences({ themeMode: mode });
      if (result.success) {
        updateUserPreferences({ themeMode: mode });
        showSuccess(`Theme preference set to ${mode.charAt(0).toUpperCase() + mode.slice(1)} Mode`);
      }
    } catch (err) {
      setPreferences(prev => ({ ...prev, themeMode: prevMode }));
      setThemeMode(prevMode);
      showError(err.message || 'Failed to update theme preference');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleSelectMobileCardDensity = async (density) => {
    if (density === preferences.mobileCardDensity) return;
    const prevDensity = preferences.mobileCardDensity || 'compact';

    // 1. Optimistic UI update + instant Frame-0 cache write
    setPreferences(prev => ({ ...prev, mobileCardDensity: density }));
    updateUserPreferences({ mobileCardDensity: density });
    localStorage.setItem('bharat_mobile_card_density', density);
    setPreferencesLoading(true);

    try {
      // 2. Persist to MongoDB through authService
      const result = await authService.updatePreferences({ mobileCardDensity: density });
      if (!result?.success) {
        throw new Error(result?.message || 'Failed to update card density preference');
      }
      showSuccess(`Mobile card view set to ${density === 'compact' ? 'Compact' : 'Expanded'}`);
    } catch (err) {
      // 3. Strict rollback on error
      setPreferences(prev => ({ ...prev, mobileCardDensity: prevDensity }));
      updateUserPreferences({ mobileCardDensity: prevDensity });
      localStorage.setItem('bharat_mobile_card_density', prevDensity);
      showError(err.message || 'Failed to update card density preference');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handleSelectDocumentPrintFormat = async (docType, format) => {
    if (!isUserAdmin) return;
    const currentDocFormat = preferences.documentPrintFormats?.[docType] || 'A4';
    if (currentDocFormat === format) return;

    const previousFormats = { ...preferences.documentPrintFormats };
    const updatedFormats = {
      ...preferences.documentPrintFormats,
      [docType]: format
    };

    setPreferences(prev => ({
      ...prev,
      documentPrintFormats: updatedFormats
    }));
    updateUserPreferences({ documentPrintFormats: updatedFormats });
    setPreferencesLoading(true);

    try {
      const result = await authService.updatePreferences({
        documentPrintFormats: { [docType]: format }
      });
      if (result.success) {
        const docLabel = DOCUMENT_CONFIG_LIST.find(d => d.id === docType)?.label || docType;
        const fmtLabel = FORMAT_METADATA[format]?.label || format;
        showSuccess(`Default print format for ${docLabel} set to ${fmtLabel}`);
      } else {
        throw new Error(result.message || 'Failed to update document print format');
      }
    } catch (err) {
      setPreferences(prev => ({
        ...prev,
        documentPrintFormats: previousFormats
      }));
      updateUserPreferences({ documentPrintFormats: previousFormats });
      showError(err.message || 'Failed to update print format preference');
    } finally {
      setPreferencesLoading(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();

    if (passwords.newPassword !== passwords.confirmPassword) {
      showError('New passwords do not match');
      return;
    }

    if (passwords.newPassword.length < 8 || !/^(?=.*[a-zA-Z])(?=.*\d)/.test(passwords.newPassword)) {
      showError('Password must be at least 8 characters and contain both letters and numbers');
      return;
    }

    setPasswordLoading(true);

    try {
      const result = await authService.changePassword(
        passwords.currentPassword,
        passwords.newPassword
      );
      if (result.success) {
        showSuccess('Password changed successfully!');
        setPasswords({
          currentPassword: '',
          newPassword: '',
          confirmPassword: ''
        });
      }
    } catch (err) {
      showError(err.message || 'Failed to change password');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Tabs Configuration
  const tabs = [
    ...(isUserAdmin ? [{ id: 'general', label: 'General', icon: Building2, desc: 'Business details' }] : []),
    ...(isUserAdmin ? [{ id: 'subscription', label: 'Subscription', icon: Crown, desc: 'Plan & Billing' }] : []),
    { id: 'printing', label: 'Printing', icon: Printer, desc: 'Document formats & print styles' },
    { id: 'preferences', label: 'Preferences', icon: Palette, desc: 'App customization' },
    { id: 'security', label: 'Security', icon: Shield, desc: 'Password & auth' }
  ];

  // Renderers for each tab
  const renderGeneralTab = () => (
    <div className="space-y-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-100 mb-1">Business Details</h2>
        <p className="text-slate-400 text-sm">Update your company information, address, and GSTIN.</p>
      </div>

      <div className="bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-6 lg:p-8 shadow-2xl relative overflow-hidden">
        {/* Decorative ambient gradient */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <form onSubmit={handleProfileSubmit} className="space-y-6 relative z-10">
          <div className="space-y-5">
            {/* Email (Read-only) */}
            <div className="group">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                Registered Email
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-4 text-slate-500">
                  <User size={18} />
                </div>
                <input
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className="w-full bg-slate-950/50 border border-white/5 text-slate-400 pl-12 pr-4 py-3 rounded-xl cursor-not-allowed outline-none"
                />
              </div>
            </div>



            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Firm Name */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  Business Name
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <Building2 size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.firmName}
                    onChange={(e) => setProfile({ ...profile, firmName: e.target.value })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                    placeholder="Enter business name"
                  />
                </div>
              </div>

              {/* Firm Phone */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  Contact Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <Phone size={18} />
                  </div>
                  <input
                    type="tel"
                    value={profile.firmPhone}
                    onChange={(e) => setProfile({ ...profile, firmPhone: e.target.value })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                    placeholder="+91 0000000000"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Firm GSTIN */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  GSTIN Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <FileText size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.firmGSTIN}
                    onChange={(e) => setProfile({ ...profile, firmGSTIN: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none uppercase font-mono placeholder:text-slate-600"
                    placeholder="22AAAAA0000A1Z5"
                    maxLength={15}
                  />
                </div>
              </div>

              {/* Firm DL */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  Drug License (DL) Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <FileText size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.firmDL}
                    onChange={(e) => setProfile({ ...profile, firmDL: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none uppercase font-mono placeholder:text-slate-600"
                    placeholder="DL-12345"
                  />
                </div>
              </div>
            </div>

            {/* Firm Address */}
            <div className="group">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                Business Address
              </label>
              <div className="relative flex">
                <div className="absolute left-4 top-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                  <MapPin size={18} />
                </div>
                <textarea
                  value={profile.firmAddress}
                  onChange={(e) => setProfile({ ...profile, firmAddress: e.target.value })}
                  className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none min-h-[100px] resize-none placeholder:text-slate-600"
                  placeholder="Enter full business address"
                />
              </div>
            </div>
          </div>

          {/* Payment Information Section */}
          <div className="pt-6 border-t border-white/5 space-y-5">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100 mb-1">Payment Information</h3>
                <p className="text-xs text-slate-400">Add payment details to your invoices for direct payments.</p>
              </div>
              <label className="flex items-center cursor-pointer">
                <div className="relative">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={profile.paymentInformation.enabled}
                    onChange={(e) => setProfile({
                      ...profile,
                      paymentInformation: { ...profile.paymentInformation, enabled: e.target.checked }
                    })}
                  />
                  <div className={`block w-10 h-6 rounded-full transition-colors ${profile.paymentInformation.enabled ? 'bg-blue-500' : 'bg-slate-700'}`}></div>
                  <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${profile.paymentInformation.enabled ? 'transform translate-x-4' : ''}`}></div>
                </div>
                <span className="ml-3 text-sm font-medium text-slate-100 select-none">Show on Invoice</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* UPI ID */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  UPI ID
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <Phone size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.paymentInformation.upiId}
                    onChange={(e) => setProfile({
                      ...profile,
                      paymentInformation: { ...profile.paymentInformation, upiId: e.target.value }
                    })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                    placeholder="bharat@upi"
                  />
                </div>
              </div>

              {/* Account Number */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  Bank Account Number
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <CreditCard size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.paymentInformation.accountNumber}
                    onChange={(e) => setProfile({
                      ...profile,
                      paymentInformation: { ...profile.paymentInformation, accountNumber: e.target.value }
                    })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                    placeholder="XXXXXXXX1234"
                  />
                </div>
              </div>

              {/* IFSC Code */}
              <div className="group">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-blue-400 transition-colors">
                  IFSC Code
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-4 text-slate-500 group-focus-within:text-blue-400 transition-colors">
                    <Building2 size={18} />
                  </div>
                  <input
                    type="text"
                    value={profile.paymentInformation.ifscCode}
                    onChange={(e) => setProfile({
                      ...profile,
                      paymentInformation: { ...profile.paymentInformation, ifscCode: e.target.value.toUpperCase() }
                    })}
                    className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none uppercase font-mono placeholder:text-slate-600"
                    placeholder="SBIN0001234"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end">
            <motion.button
              type="submit"
              disabled={profileLoading}
              whileHover={motionConfig.isMobile ? {} : { scale: profileLoading ? 1 : 1.02 }}
              whileTap={motionConfig.isMobile ? {} : { scale: profileLoading ? 1 : 0.98 }}
              className="px-6 py-3 font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-xl shadow-[0_0_20px_rgba(37,99,235,0.2)] flex items-center justify-center gap-2 transition-all min-w-[150px]"
            >
              {profileLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-5 h-5" />
                  Save Changes
                </>
              )}
            </motion.button>
          </div>
        </form>
      </div>
    </div>
  );

  const renderPreferencesTab = () => (
    <div className="space-y-6">
      <div className="mb-4 sm:mb-6">
        <h2 className="text-lg sm:text-xl font-bold text-slate-100 mb-1">User Preferences</h2>
        <p className="text-slate-400 text-xs sm:text-sm">Customize your dashboard appearance and application experience.</p>
      </div>

      <div className="bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-4 sm:p-6 lg:p-8 shadow-2xl relative overflow-hidden">
        {/* Decorative ambient gradient */}
        <div className="absolute top-0 left-0 -ml-20 -mt-20 w-64 h-64 bg-fuchsia-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="space-y-4 sm:space-y-6 relative z-10">
          
          {/* Appearance / Theme Mode Selector */}
          <div className="p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 space-y-3 sm:space-y-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-amber-500/10 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.1)] shrink-0">
                <Palette className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Interface Appearance</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">Select your preferred visual theme across devices and sessions.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
              {[
                { id: 'dark', label: 'Dark Mode', desc: 'Sleek slate contrast', icon: Moon, activeBorder: 'border-blue-500/80 bg-blue-500/10 text-blue-400' },
                { id: 'light', label: 'Light Mode', desc: 'Crisp daylight canvas', icon: Sun, activeBorder: 'border-amber-500/80 bg-amber-500/10 text-amber-400' },
                { id: 'system', label: 'System Sync', desc: 'Matches device OS', icon: Monitor, activeBorder: 'border-emerald-500/80 bg-emerald-500/10 text-emerald-400' }
              ].map((item) => {
                const IconComponent = item.icon;
                const isSelected = (preferences.themeMode || activeThemeMode) === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectThemeMode(item.id)}
                    disabled={preferencesLoading}
                    className={`flex items-center gap-3 p-2.5 sm:p-3.5 rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                      isSelected
                        ? `${item.activeBorder} shadow-sm`
                        : 'border-white/5 bg-slate-900/40 text-slate-400 hover:text-slate-200 hover:border-white/10 hover:bg-slate-900/80'
                    }`}
                  >
                    <div className={`p-2 rounded-lg shrink-0 ${isSelected ? 'bg-white/10' : 'bg-slate-800'}`}>
                      <IconComponent className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                        {item.label}
                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Card Density Selector */}
          <div className="p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 space-y-3 sm:space-y-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-emerald-500/10 rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.1)] shrink-0">
                <Smartphone className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Mobile Card View</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">Choose how bills and transactions appear on your mobile screen.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
              {[
                { 
                  id: 'compact', 
                  label: 'Compact (Recommended)', 
                  desc: 'Clean summary cards. Tap arrow to expand.', 
                  icon: Minimize2, 
                  activeBorder: 'border-emerald-500/80 bg-emerald-500/10 text-emerald-400' 
                },
                { 
                  id: 'expanded', 
                  label: 'Expanded', 
                  desc: 'Shows all information on cards at once.', 
                  icon: Maximize2, 
                  activeBorder: 'border-blue-500/80 bg-blue-500/10 text-blue-400' 
                }
              ].map((item) => {
                const IconComponent = item.icon;
                const isSelected = (preferences.mobileCardDensity || 'compact') === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectMobileCardDensity(item.id)}
                    disabled={preferencesLoading}
                    className={`flex items-center gap-3 p-2.5 sm:p-3.5 rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                      isSelected
                        ? `${item.activeBorder} shadow-sm`
                        : 'border-white/5 bg-slate-900/40 text-slate-400 hover:text-slate-200 hover:border-white/10 hover:bg-slate-900/80'
                    }`}
                  >
                    <div className={`p-2 rounded-lg shrink-0 ${isSelected ? 'bg-white/10' : 'bg-slate-800'}`}>
                      <IconComponent className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                        {item.label}
                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Pill Toggle for Calculator */}
          <div className="flex items-start sm:items-center justify-between p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 hover:border-white/10 transition-colors gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-fuchsia-500/10 rounded-xl shadow-[0_0_15px_rgba(217,70,239,0.1)] shrink-0">
                <Calculator className="w-5 h-5 sm:w-6 sm:h-6 text-fuchsia-400" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Floating Calculator</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-sm">Keep a handy calculator accessible at all times on the bottom right of your screen.</p>
              </div>
            </div>
            
            <button 
              onClick={handleToggleCalculator}
              disabled={preferencesLoading}
              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-500 focus-visible:ring-opacity-75 disabled:opacity-50 disabled:cursor-wait ${
                preferences.showCalculator ? 'bg-fuchsia-500' : 'bg-slate-700'
              }`}
            >
              <span className="sr-only">Toggle Calculator</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-300 ease-in-out ${
                  preferences.showCalculator ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Custom Pill Toggle for Batch & FIFO Tracking */}
          <div className="flex items-start sm:items-center justify-between p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 hover:border-white/10 transition-colors gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-blue-500/10 rounded-xl shadow-[0_0_15px_rgba(59,130,246,0.1)] shrink-0">
                <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Enable Batch & FIFO Tracking</h3>
                  {!isUserAdmin && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase bg-slate-800 text-slate-400 border border-slate-700/60 rounded-md">
                      Admin Only
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-sm">Use comprehensive batch management, expiry tracking, and FIFO allocation for inventory.</p>
              </div>
            </div>
            
            <button 
              onClick={handleToggleBatchTracking}
              disabled={preferencesLoading || !isUserAdmin}
              title={!isUserAdmin ? "Only administrators can configure batch tracking" : "Toggle Batch & FIFO tracking"}
              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-opacity-75 disabled:opacity-50 ${
                !isUserAdmin ? 'disabled:cursor-not-allowed' : 'disabled:cursor-wait'
              } ${
                preferences.enableBatchTracking ? 'bg-blue-500' : 'bg-slate-700'
              }`}
            >
              <span className="sr-only">Toggle Batch Tracking</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-300 ease-in-out ${
                  preferences.enableBatchTracking ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Placeholder for future preferences */}
          <div className="flex items-start sm:items-center justify-between p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 opacity-50 cursor-not-allowed gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-slate-800 rounded-xl shrink-0">
                <Bell className="w-5 h-5 sm:w-6 sm:h-6 text-slate-400" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Email Notifications</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-sm">Receive daily transaction summaries and stock alerts. (Coming Soon)</p>
              </div>
            </div>
            <div className="h-7 w-14 rounded-full bg-slate-800 shrink-0" />
          </div>

        </div>
      </div>
    </div>
  );

  const renderPrintingTab = () => (
    <div className="space-y-6">
      <div className="mb-4 sm:mb-6">
        <h2 className="text-lg sm:text-xl font-bold text-slate-100 mb-1">Printing & Document Formats</h2>
        <p className="text-slate-400 text-xs sm:text-sm">Configure default paper dimensions, receipt styles, and public customer printing.</p>
      </div>

      <div className="bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-4 sm:p-6 lg:p-8 shadow-2xl relative overflow-hidden">
        {/* Ambient gradient */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="space-y-4 sm:space-y-6 relative z-10">

          {/* Default Document Print Formats */}
          <div className="p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 space-y-3 sm:space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 sm:gap-4">
                <div className="p-2.5 sm:p-3 bg-sky-500/10 rounded-xl shadow-[0_0_15px_rgba(14,165,233,0.1)] shrink-0">
                  <Printer className="w-5 h-5 sm:w-6 sm:h-6 text-sky-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Default Document Print Formats</h3>
                    {!isUserAdmin && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase bg-slate-800 text-slate-400 border border-slate-700/60 rounded-md">
                        Admin Only
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                    Configure default paper sizes and print styles for each document type across your firm.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {DOCUMENT_CONFIG_LIST.map((doc) => {
                const currentFormat = preferences.documentPrintFormats?.[doc.id] || 'A4';
                const allowedFormats = DOCUMENT_CAPABILITY_MATRIX[doc.id] || ['A4'];
                const DocIcon = doc.icon;

                return (
                  <div
                    key={doc.id}
                    className="p-3 sm:p-3.5 bg-slate-900/40 rounded-xl border border-white/5 flex flex-col justify-between gap-2.5 sm:gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-slate-800/80 text-slate-300 shrink-0">
                          <DocIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-semibold text-slate-200 block truncate">{doc.label}</span>
                          <span className="text-[11px] sm:text-xs text-slate-400 line-clamp-1">{doc.desc}</span>
                        </div>
                      </div>
                      <span className="text-[10px] sm:text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/50 shrink-0">
                        {FORMAT_METADATA[currentFormat]?.label || currentFormat}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/5">
                      {allowedFormats.map((fmtKey) => {
                        const meta = FORMAT_METADATA[fmtKey];
                        const isSelected = currentFormat === fmtKey || (fmtKey === 'A4' && currentFormat === 'A5');
                        return (
                          <button
                            key={fmtKey}
                            type="button"
                            disabled={!isUserAdmin || preferencesLoading}
                            onClick={() => handleSelectDocumentPrintFormat(doc.id, fmtKey)}
                            className={`text-xs px-3 py-2 min-h-[40px] rounded-lg font-medium transition-all ${
                              isSelected
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50 shadow-xs'
                                : 'bg-slate-800/50 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-transparent'
                            } ${!isUserAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            {meta?.label || fmtKey}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Public Customer Invoice Printing */}
          <div className="flex items-start sm:items-center justify-between p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 hover:border-white/10 transition-colors gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-emerald-500/10 rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.1)] shrink-0">
                <Printer className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Public Customer Invoice Printing</h3>
                  {!isUserAdmin && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase bg-slate-800 text-slate-400 border border-slate-700/60 rounded-md">
                      Admin Only
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-sm">Allow customers viewing the shared public link to print the invoice directly.</p>
              </div>
            </div>
            
            <button 
              onClick={handleTogglePublicPrint}
              disabled={preferencesLoading || !isUserAdmin}
              title={!isUserAdmin ? "Only administrators can configure public invoice printing" : "Toggle customer print button on public invoice"}
              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-opacity-75 disabled:opacity-50 ${
                !isUserAdmin ? 'disabled:cursor-not-allowed' : 'disabled:cursor-wait'
              } ${
                preferences.allowPublicInvoicePrint ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span className="sr-only">Toggle Public Invoice Printing</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-300 ease-in-out ${
                  preferences.allowPublicInvoicePrint ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* A5 Print Capacity Warning Toggle (Per-user preference accessible to all authenticated users) */}
          <div className="flex items-start sm:items-center justify-between p-3.5 sm:p-5 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-white/5 hover:border-white/10 transition-colors gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-amber-500/10 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.1)] shrink-0">
                <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-100 text-sm sm:text-base">Show A5 capacity warnings</h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-sm">
                  Alert when an invoice exceeds practical capacity (~12 rows) for A5 double-copy print layout.
                </p>
              </div>
            </div>
            
            <button 
              type="button"
              onClick={handleToggleA5CapacityWarning}
              disabled={preferencesLoading}
              title="Toggle A5 capacity warning"
              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-opacity-75 disabled:opacity-50 ${
                preferences.showA5CapacityWarning ? 'bg-amber-500' : 'bg-slate-700'
              }`}
            >
              <span className="sr-only">Toggle A5 Capacity Warning</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-300 ease-in-out ${
                  preferences.showA5CapacityWarning ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Thermal Printer Hardware Guidance Notice */}
          <div className="p-3.5 sm:p-5 bg-sky-950/20 border border-sky-800/40 rounded-xl sm:rounded-2xl space-y-2">
            <div className="flex items-center gap-2 text-sky-400 font-semibold text-xs sm:text-sm">
              <Printer className="w-4 h-4 shrink-0" />
              <span>Recommended Thermal Printer Configuration</span>
            </div>
            <ul className="text-[11px] sm:text-xs text-slate-300 space-y-1 list-disc list-inside">
              <li>In the browser print dialog (<span className="font-mono text-sky-300">Ctrl + P</span>), set <strong>Margins</strong> to <strong>None</strong> or <strong>Minimum</strong>.</li>
              <li>Set <strong>Scale</strong> to <strong>100%</strong> (Default) for sharp receipts without font blur.</li>
              <li>Select the Paper Size matching your roll: <strong>80mm (Receipt)</strong> or <strong>58mm</strong>.</li>
              <li>Uncheck <strong>Headers and Footers</strong> to remove unwanted URL and timestamp stamps.</li>
            </ul>
          </div>

        </div>
      </div>
    </div>
  );

  const renderSecurityTab = () => (
    <div className="space-y-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-100 mb-1">Security Settings</h2>
        <p className="text-slate-400 text-sm">Manage your password and secure your account.</p>
      </div>

      <div className="bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-6 lg:p-8 shadow-2xl relative overflow-hidden">
        {/* Decorative ambient gradient */}
        <div className="absolute bottom-0 right-0 -mr-20 -mb-20 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <form onSubmit={handlePasswordSubmit} className="space-y-6 relative z-10 max-w-xl">
          {/* Current Password */}
          <div className="group">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-amber-400 transition-colors">
              Current Password
            </label>
            <div className="relative flex items-center">
              <div className="absolute left-4 text-slate-500 group-focus-within:text-amber-400 transition-colors">
                <Lock size={18} />
              </div>
              <input
                type={showCurrentPassword ? 'text' : 'password'}
                value={passwords.currentPassword}
                onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
                className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 pl-12 pr-12 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                placeholder="Enter current password"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                className="absolute right-4 text-slate-500 hover:text-slate-100 transition-colors"
              >
                {showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {/* New Password */}
          <div className="group">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-amber-400 transition-colors">
              New Password
            </label>
            <div className="relative flex items-center">
              <div className="absolute left-4 text-slate-500 group-focus-within:text-amber-400 transition-colors">
                <Shield size={18} />
              </div>
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={passwords.newPassword}
                onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 pl-12 pr-12 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                placeholder="Enter new password"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                className="absolute right-4 text-slate-500 hover:text-slate-100 transition-colors"
              >
                {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-2 ml-1">Must be at least 6 characters long.</p>
          </div>

          {/* Confirm New Password */}
          <div className="group">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block group-focus-within:text-amber-400 transition-colors">
              Confirm New Password
            </label>
            <div className="relative flex items-center">
              <div className="absolute left-4 text-slate-500 group-focus-within:text-amber-400 transition-colors">
                <CheckCircle size={18} />
              </div>
              <input
                type="password"
                value={passwords.confirmPassword}
                onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
                className="w-full bg-slate-800/40 border border-white/5 text-slate-100 focus:bg-slate-800/80 focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/50 pl-12 pr-4 py-3 rounded-xl transition-all outline-none placeholder:text-slate-600"
                placeholder="Confirm new password"
              />
            </div>
            {passwords.newPassword && passwords.confirmPassword && (
              <motion.p 
                initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }}
                className={`text-xs mt-2 ml-1 flex items-center gap-1 font-medium ${passwords.newPassword === passwords.confirmPassword ? 'text-emerald-400' : 'text-red-400'}`}
              >
                {passwords.newPassword === passwords.confirmPassword ? '✓ Passwords match perfectly' : '✗ Passwords do not match'}
              </motion.p>
            )}
          </div>

          <div className="pt-4">
            <motion.button
              type="submit"
              disabled={passwordLoading || !passwords.currentPassword || !passwords.newPassword || !passwords.confirmPassword}
              whileHover={motionConfig.isMobile ? {} : { scale: passwordLoading ? 1 : 1.02 }}
              whileTap={motionConfig.isMobile ? {} : { scale: passwordLoading ? 1 : 0.98 }}
              className="w-full py-3 font-medium bg-amber-600 hover:bg-amber-500 text-white rounded-xl shadow-[0_0_20px_rgba(217,119,6,0.2)] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {passwordLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <Lock className="w-5 h-5" />
                  Update Password
                </>
              )}
            </motion.button>
          </div>
        </form>
      </div>
    </div>
  );

  const renderSubscriptionTab = () => (
    <div className="space-y-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-100 mb-1">Subscription & Billing</h2>
        <p className="text-slate-400 text-sm">Manage your SaaS plan and view billing status.</p>
      </div>

      <div className="bg-slate-900/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-6 lg:p-8 shadow-2xl relative overflow-hidden">
        {/* Decorative ambient gradient */}
        {(planName === 'Professional' || planName === 'Business') ? (
          <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
        ) : (
          <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        )}

        <div className="relative z-10">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 bg-slate-950/40 rounded-2xl border border-white/5 p-6 hover:border-white/10 transition-colors">
            <div className="flex items-center gap-5 w-full md:w-auto">
              <div className="p-4 bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl border border-white/5 shadow-inner">
                <CreditCard className="w-8 h-8 text-blue-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm mb-1 uppercase tracking-wider font-semibold">Current Plan</p>
                <div className="flex items-center gap-3">
                  <h3 className="text-2xl font-bold text-slate-100">{planName}</h3>
                  {isTrial && <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-500/20 text-blue-400 border border-blue-500/30">TRIAL</span>}
                </div>
              </div>
            </div>

            <div className="w-full md:w-auto flex flex-col md:items-end">
              <p className="text-slate-400 text-sm mb-1 uppercase tracking-wider font-semibold">Status</p>
              {isExpired ? (
                <span className="text-red-400 font-medium">Expired</span>
              ) : isGrace ? (
                <span className="text-amber-400 font-medium">Grace Period ({daysRemaining} days left)</span>
              ) : (
                <span className="text-emerald-400 font-medium">Active ({daysRemaining} days remaining)</span>
              )}
            </div>

            <div className="w-full md:w-auto mt-4 md:mt-0">
              <Link
                to="/subscription"
                className="btn btn-primary w-full md:w-auto px-6 py-3 flex items-center justify-center gap-2 text-sm font-semibold"
              >
                <Crown className="w-5 h-5" />
                {isExpired ? 'Renew Now' : 'Upgrade Plan'}
              </Link>
            </div>
          </div>
          
          <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
            <div className="w-1.5 h-1.5 rounded-full bg-slate-500" />
            Billing is processed securely. To view detailed plan comparisons, click the upgrade button.
          </div>
        </div>
      </div>
    </div>
  );

  if (loading) {
    return <SettingsPageSkeleton />;
  }

  return (
    <div className="max-w-[1400px] mx-auto min-h-[calc(100vh-8rem)] flex flex-col">
      {/* Page Header */}
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-100 tracking-tight">Settings</h1>
        <p className="text-slate-400 text-xs sm:text-sm mt-1 sm:mt-2">Manage your account, preferences, and printing configuration.</p>
      </div>

      {/* Mobile Horizontal Tabs Pill Bar */}
      <div className="lg:hidden flex items-center gap-1.5 p-1.5 bg-slate-900/80 border border-slate-800 rounded-xl overflow-x-auto no-scrollbar mb-6">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col lg:flex-row gap-8 flex-1">
        
        {/* Sidebar Navigation (Desktop) */}
        <div className="hidden lg:block lg:w-72 flex-shrink-0">
          <div className="bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-2xl p-3 shadow-xl sticky top-24">
            <nav className="flex flex-col gap-1">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-4 px-4 py-3.5 rounded-xl transition-all duration-300 w-full text-left group ${
                      isActive ? 'bg-slate-800/80 shadow-md' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId={motionConfig.isMobile ? undefined : "activeTabIndicator"}
                        className="absolute left-0 w-1 h-8 bg-blue-500 rounded-r-full"
                        initial={false}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                    <div className={`p-2 rounded-lg transition-colors ${
                      isActive ? 'bg-blue-500/20 text-blue-400' : 'bg-slate-800 text-slate-400 group-hover:text-slate-300 group-hover:bg-slate-700'
                    }`}>
                      <tab.icon size={20} />
                    </div>
                    <div className="flex-1">
                      <span className={`block font-semibold text-sm transition-colors ${
                        isActive ? 'text-slate-100' : 'text-slate-400 group-hover:text-slate-200'
                      }`}>
                        {tab.label}
                      </span>
                      <span className="text-xs text-slate-500 truncate block mt-0.5">{tab.desc}</span>
                    </div>
                    <ChevronRight size={16} className={`transition-transform duration-300 ${
                      isActive ? 'text-blue-500 opacity-100 translate-x-1' : 'text-slate-600 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0'
                    }`} />
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 min-w-0">
          {activeTab === 'general' && renderGeneralTab()}
          {activeTab === 'subscription' && renderSubscriptionTab()}
          {activeTab === 'printing' && renderPrintingTab()}
          {activeTab === 'preferences' && renderPreferencesTab()}
          {activeTab === 'security' && renderSecurityTab()}
        </div>

      </div>
    </div>
  );
}
