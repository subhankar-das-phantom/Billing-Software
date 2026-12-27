import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  X,
  Eye,
  EyeOff,
  UserPlus,
  Users,
  Activity,
  DollarSign,
  AlertCircle,
  Check,
  Key,
  ToggleLeft,
  ToggleRight,
  Edit2,
  Trash2,
  RefreshCw
} from 'lucide-react';
import { employeeService } from '../../services/employees/employeeService';
import { useMotionConfig, useFirstVisit, useDebounce, useSWR, invalidateCachePattern, useListFilterParams } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';
import { formatDateForInput } from '../../utils/formatters';
import { EmployeesPageSkeleton } from './EmployeesPageSkeleton';

// Format currency
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount || 0);
};

// Format date
const formatDate = (date) => {
  if (!date) return 'Never';
  return new Date(date).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

// Status Badge Component
const StatusBadge = ({ isActive }) => {
  if (isActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-slate-500/20 text-slate-400 border border-slate-500/30">
      Inactive
    </span>
  );
};

// Create/Edit Employee Modal
const EmployeeModal = ({ isOpen, onClose, employee, onSave }) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    address: '',
    dob: '',
    govIdType: '',
    govIdCustomType: '',
    govIdNumber: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (employee) {
      const knownGovIdTypes = ['Aadhar', 'PAN', 'Driving License', 'Voter Card'];
      let gType = employee.govId?.type || '';
      let gCustom = '';
      
      if (gType && !knownGovIdTypes.includes(gType)) {
        gCustom = gType;
        gType = 'Other';
      }

      setFormData({
        name: employee.name || '',
        email: employee.email || '',
        password: '',
        phone: employee.phone || '',
        address: employee.address || '',
        dob: employee.dob ? formatDateForInput(employee.dob) : '',
        govIdType: gType,
        govIdCustomType: gCustom,
        govIdNumber: employee.govId?.number || ''
      });
    } else {
      // Reset form completely for new employee
      setFormData({
        name: '',
        email: '',
        password: '',
        phone: '',
        address: '',
        dob: '',
        govIdType: '',
        govIdCustomType: '',
        govIdNumber: ''
      });
    }
    setError('');
    setShowPassword(false);
  }, [employee, isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (employee) {
        // Update existing employee (don't send password if empty)
        const updateData = { ...formData };
        if (updateData.govIdType && updateData.govIdNumber) {
          const type = updateData.govIdType === 'Other' ? updateData.govIdCustomType : updateData.govIdType;
          updateData.govId = { type, number: updateData.govIdNumber };
        } else {
          updateData.govId = null; // Clear if empty
        }
        delete updateData.password;
        delete updateData.govIdType;
        delete updateData.govIdCustomType;
        delete updateData.govIdNumber;
        
        await employeeService.updateEmployee(employee.id, updateData);
      } else {
        // Create new employee
        if (!formData.password) {
          setError('Password is required for new employees');
          setLoading(false);
          return;
        }
        if (formData.password.length < 8 || !/^(?=.*[a-zA-Z])(?=.*\d)/.test(formData.password)) {
          setError('Password must be at least 8 characters and contain both letters and numbers');
          setLoading(false);
          return;
        }
        const createData = { ...formData };
        if (createData.govIdType && createData.govIdNumber) {
          const type = createData.govIdType === 'Other' ? createData.govIdCustomType : createData.govIdType;
          createData.govId = { type, number: createData.govIdNumber };
        }
        delete createData.govIdType;
        delete createData.govIdCustomType;
        delete createData.govIdNumber;

        await employeeService.createEmployee(createData);
      }
      onSave();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save employee');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-slate-800 rounded-xl border border-slate-700 w-full max-w-md p-6"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-slate-100">
              {employee ? 'Edit Employee' : 'Add New Employee'}
            </h2>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-700 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-sm flex items-center gap-2">
              <AlertCircle size={16} />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                name="emp_name_new"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Enter full name"
                autoComplete="off"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                Email *
              </label>
              <input
                type="email"
                name="emp_email_new"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Enter email address"
                autoComplete="off"
                required
                disabled={!!employee}
              />
            </div>

            {!employee && (
              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">
                  Password *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="emp_password_new"
                    value={formData.password}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                    className="w-full px-4 py-2.5 pr-12 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                    placeholder="Enter password (min 6 chars)"
                    autoComplete="new-password"
                    minLength={6}
                    required={!employee}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 transition-colors"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                Phone
              </label>
              <input
                type="tel"
                name="emp_phone_new"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Optional"
                autoComplete="off"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                name="emp_dob_new"
                value={formData.dob}
                onChange={e => setFormData({ ...formData, dob: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                autoComplete="off"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                Address
              </label>
              <textarea
                name="emp_address_new"
                value={formData.address}
                onChange={e => setFormData({ ...formData, address: e.target.value })}
                className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none h-20"
                placeholder="Optional"
                autoComplete="off"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">
                  Gov ID Type
                </label>
                <select
                  value={formData.govIdType}
                  onChange={e => setFormData({ ...formData, govIdType: e.target.value, govIdNumber: '', govIdCustomType: '' })}
                  className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
                >
                  <option value="">None</option>
                  <option value="Aadhar">Aadhar</option>
                  <option value="PAN">PAN</option>
                  <option value="Driving License">Driving License</option>
                  <option value="Voter Card">Voter Card</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              {formData.govIdType === 'Other' && (
                <div>
                  <label className="block text-sm font-medium text-slate-400 mb-1">
                    Specify Type
                  </label>
                  <input
                    type="text"
                    name="emp_govid_custom"
                    value={formData.govIdCustomType}
                    onChange={e => setFormData({ ...formData, govIdCustomType: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                    placeholder="E.g. Passport"
                    autoComplete="off"
                    required
                  />
                </div>
              )}
              <div className={formData.govIdType === 'Other' ? "sm:col-span-2" : ""}>
                <label className="block text-sm font-medium text-slate-400 mb-1">
                  ID Number
                </label>
                <input
                  type="text"
                  name="emp_govid_new"
                  value={formData.govIdNumber}
                  onChange={e => setFormData({ ...formData, govIdNumber: e.target.value })}
                  disabled={!formData.govIdType}
                  className="w-full px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors disabled:opacity-50"
                  placeholder={formData.govIdType ? 'Enter ID number' : 'Select ID type first'}
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 px-4 py-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    {employee ? 'Update' : 'Create'}
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

// Password Reset Modal
const PasswordResetModal = ({ isOpen, onClose, employee, onSave }) => {
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setNewPassword('');
    setError('');
    setShowPassword(false);
  }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8 || !/^(?=.*[a-zA-Z])(?=.*\d)/.test(newPassword)) {
      setError('Password must be at least 8 characters and contain both letters and numbers');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await employeeService.resetPassword(employee.id, newPassword);
      onSave();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !employee) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-slate-800 rounded-xl border border-slate-700 w-full max-w-md p-6"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-slate-100">Reset Password</h2>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-700 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          <p className="text-slate-400 mb-4">
            Reset password for <span className="text-slate-100 font-medium">{employee.name}</span>
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-sm flex items-center gap-2">
              <AlertCircle size={16} />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div>
              <label className="block text-sm font-medium text-slate-400 mb-1">
                New Password *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="emp_reset_password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2.5 pr-12 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  placeholder="Enter new password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 transition-colors"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 px-4 py-2.5 rounded-lg bg-orange-600 text-slate-100 hover:bg-orange-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    Resetting...
                  </>
                ) : (
                  <>
                    <Key size={16} />
                    Reset Password
                  </>
                )}
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

// Employee Card Component
const EmployeeCard = ({ employee, onEdit, onResetPassword, onToggleStatus, isMobile, isFirstVisit, currentPath }) => {
  const [toggling, setToggling] = useState(false);

  const handleToggle = async () => {
    setToggling(true);
    try {
      await onToggleStatus(employee.id, !employee.isActive);
    } finally {
      setToggling(false);
    }
  };

  return (
    <motion.div
      initial={isFirstVisit ? (isMobile ? { opacity: 0 } : { opacity: 0, y: 20 }) : false}
      animate={{ opacity: 1, y: 0 }}
      transition={isMobile ? { duration: 0.15 } : { type: 'spring', stiffness: 300 }}
      className="bg-slate-800/50 rounded-xl border border-slate-700 p-3.5 sm:p-5 hover:border-slate-600 transition-colors"
    >
      <div className="flex items-start justify-between mb-3 sm:mb-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-1">
          <div className="relative shrink-0">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-blue-500/10 dark:bg-blue-500/15 border border-blue-500/20 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold text-sm sm:text-lg">
              {employee.name?.charAt(0)?.toUpperCase() || 'E'}
            </div>
            {/* Online indicator */}
            {employee.isOnline && (
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 bg-emerald-500 rounded-full border-2 border-slate-800 animate-pulse" 
                    title="Currently online" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm sm:text-base text-slate-100 flex items-center gap-1.5 sm:gap-2 truncate">
              <span className="truncate">{employee.name}</span>
              {employee.isOnline && (
                <span className="text-[10px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-400 rounded font-medium shrink-0">Online</span>
              )}
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 truncate">{employee.email}</p>
          </div>
        </div>
        <div className="shrink-0">
          <StatusBadge isActive={employee.isActive} />
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-3 sm:mb-4">
        <div className="bg-slate-900/50 rounded-lg p-2 sm:p-3">
          <p className="text-[10px] sm:text-xs text-slate-500 mb-0.5 sm:mb-1">Invoices</p>
          <p className="text-sm sm:text-lg font-mono font-semibold text-slate-100">{employee.metrics?.invoicesCreatedCount || 0}</p>
        </div>
        <div className="bg-slate-900/50 rounded-lg p-2 sm:p-3">
          <p className="text-[10px] sm:text-xs text-slate-500 mb-0.5 sm:mb-1">Sales</p>
          <p className="text-sm sm:text-lg font-mono font-semibold text-emerald-400">{formatCurrency(employee.metrics?.totalSalesGenerated)}</p>
        </div>
        <div className="bg-slate-900/50 rounded-lg p-2 sm:p-3">
          <p className="text-[10px] sm:text-xs text-slate-500 mb-0.5 sm:mb-1">Payments</p>
          <p className="text-sm sm:text-lg font-mono font-semibold text-slate-100">{employee.metrics?.paymentsRecordedCount || 0}</p>
        </div>
        <div className="bg-slate-900/50 rounded-lg p-2 sm:p-3">
          <p className="text-[10px] sm:text-xs text-slate-500 mb-0.5 sm:mb-1">Last Active</p>
          <p className="text-xs sm:text-sm font-medium text-slate-300 truncate">{formatDate(employee.metrics?.lastActivityAt)}</p>
        </div>
      </div>

      {/* Actions */}
      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 pt-3 border-t border-slate-700">
        <Link
          to={`/employees/${employee.id || employee._id}`}
          state={{ from: currentPath }}
          className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] py-2 rounded-lg bg-slate-700/50 text-slate-300 hover:bg-slate-700 transition-colors text-xs sm:text-sm font-medium sm:flex-1"
        >
          <Eye size={14} />
          View
        </Link>
        <button
          onClick={() => onEdit(employee)}
          className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] py-2 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition-colors text-xs sm:text-sm font-medium sm:flex-1"
        >
          <Edit2 size={14} />
          Edit
        </button>
        <button
          onClick={() => onResetPassword(employee)}
          className="flex items-center justify-center gap-1.5 px-3 min-h-[44px] py-2 rounded-lg bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 transition-colors text-xs sm:text-sm font-medium sm:flex-1"
        >
          <Key size={14} />
          Reset Pass
        </button>
        <button
          onClick={handleToggle}
          disabled={toggling}
          className={`flex items-center justify-center gap-1.5 px-3 min-h-[44px] py-2 rounded-lg transition-colors text-xs sm:text-sm font-medium sm:flex-1 ${
            employee.isActive
              ? 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
              : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
          }`}
        >
          {toggling ? (
            <RefreshCw size={14} className="animate-spin" />
          ) : employee.isActive ? (
            <>
              <ToggleRight size={14} />
              Disable
            </>
          ) : (
            <>
              <ToggleLeft size={14} />
              Enable
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
};

// Main Page Component
export default function EmployeesPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { params: filterParams, setParam } = useListFilterParams({ search: '', status: 'all' });
  const urlSearch = filterParams.search;
  const statusFilter = filterParams.status;

  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch] = useDebounce(searchTerm, 300);
  const lastSyncedSearchRef = useRef(urlSearch);

  // Sync debounced search to URL
  useEffect(() => {
    setParam('search', debouncedSearch);
    lastSyncedSearchRef.current = debouncedSearch;
  }, [debouncedSearch, setParam]);

  // Sync external URL changes into search input
  useEffect(() => {
    if (urlSearch !== lastSyncedSearchRef.current) {
      lastSyncedSearchRef.current = urlSearch;
      setSearchTerm(urlSearch);
    }
  }, [urlSearch]);

  const [showModal, setShowModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);

  const motionConfig = useMotionConfig();
  const { isMobile } = motionConfig;
  const isFirstVisit = useFirstVisit('employees');

  const { data, isLoading, isValidating, mutate } = useSWR(
    `employees-list-${urlSearch}-${statusFilter}`,
    () => employeeService.getEmployees({ search: urlSearch, status: statusFilter }),
    { ttl: 30 * 1000 }
  );

  const employees = data?.employees || [];

  const stats = useMemo(() => {
    const activeCount = employees.filter(e => e.isActive).length;
    const totalSales = employees.reduce((sum, e) => sum + (e.metrics?.totalSalesGenerated || 0), 0);
    return {
      total: employees.length,
      active: activeCount,
      totalSales
    };
  }, [employees]);

  // Auto-refresh every 30 seconds to update online status silently
  useEffect(() => {
    const refreshInterval = setInterval(() => {
      mutate();
    }, 30 * 1000); // 30 seconds

    return () => clearInterval(refreshInterval);
  }, [mutate]);

  const handleEdit = (employee) => {
    setSelectedEmployee(employee);
    setShowModal(true);
  };

  const handleResetPassword = (employee) => {
    setSelectedEmployee(employee);
    setShowPasswordModal(true);
  };

  const handleToggleStatus = async (id, newStatus) => {
    try {
      await employeeService.toggleStatus(id, newStatus);
      mutate();
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  const handleAddNew = () => {
    setSelectedEmployee(null);
    setShowModal(true);
  };

  // Stat cards data
  const statCards = [
    { label: 'Total Employees', value: stats.total, icon: Users, color: 'blue' },
    { label: 'Active', value: stats.active, icon: Activity, color: 'emerald' },
    { label: 'Total Sales', value: formatCurrency(stats.totalSales), icon: DollarSign, color: 'accent' }
  ];

  if (isLoading && employees.length === 0 && !searchTerm && statusFilter === 'all') {
    return <EmployeesPageSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-100">Employee Management</h1>
            <RefreshIndicator isRefreshing={isValidating} size="sm" showText />
          </div>
          <p className="text-slate-400 mt-1">Manage your team members and their access</p>
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleAddNew}
          className="btn btn-primary flex items-center gap-2"
        >
          <UserPlus size={18} />
          Add Employee
        </motion.button>
      </div>

      {/* Stats - 2-col on mobile with 3rd card spanning full width */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
        {statCards.map((stat, index) => {
          const isLastOddCard = index === 2;
          return (
            <motion.div
              key={stat.label}
              initial={isFirstVisit ? (isMobile ? { opacity: 0 } : { opacity: 0, y: 20 }) : false}
              animate={{ opacity: 1, y: 0 }}
              transition={isMobile ? { duration: 0.15 } : { delay: index * 0.1 }}
              className={`bg-slate-800/50 rounded-xl border border-slate-700 p-3 sm:p-5 ${
                isLastOddCard ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="min-w-0 pr-1">
                  <p className="text-xs lg:text-sm text-slate-400 truncate">{stat.label}</p>
                  <p className="text-lg sm:text-xl lg:text-2xl font-bold font-mono text-slate-100 mt-0.5 sm:mt-1 truncate">{stat.value}</p>
                </div>
                <div className={`w-8 h-8 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-${stat.color}-500/20 flex items-center justify-center shrink-0`}>
                  <stat.icon className={`text-${stat.color}-400 w-4 h-4 sm:w-6 sm:h-6`} />
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search employees by name or email..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                lastSyncedSearchRef.current = '';
                setParam('search', '');
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 p-1"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={e => setParam('status', e.target.value === 'all' ? '' : e.target.value)}
          className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
        >
          <option value="all">All Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Employee Grid */}
      {isLoading && employees.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <RefreshCw className="animate-spin text-blue-400" size={32} />
        </div>
      ) : employees.length === 0 ? (
        <div className="text-center py-12">
          <Users className="mx-auto text-slate-600 mb-4" size={48} />
          <h3 className="text-lg font-medium text-slate-400">No employees found</h3>
          <p className="text-slate-500 mt-1">Add your first employee to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {employees.map(employee => (
            <EmployeeCard
              key={employee.id}
              employee={employee}
              onEdit={handleEdit}
              onResetPassword={handleResetPassword}
              onToggleStatus={handleToggleStatus}
              isMobile={isMobile}
              isFirstVisit={isFirstVisit}
              currentPath={location.pathname + location.search}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      <EmployeeModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        employee={selectedEmployee}
        onSave={() => mutate()}
      />
      <PasswordResetModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        employee={selectedEmployee}
        onSave={() => mutate()}
      />
    </div>
  );
}
