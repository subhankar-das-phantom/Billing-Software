import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Download,
  X,
  ArrowLeft,
  FileText,
  File,
  Calendar,
  CheckCircle,
  Loader2
} from 'lucide-react';
import { formatDate } from '../../../utils/formatters';

const ENTITY_LABELS = {
  invoices: 'Invoices',
  purchases: 'Purchases',
  'debit-notes': 'Debit Notes',
  'credit-notes': 'Credit Notes',
  'inventory-movements': 'Inventory Ledger',
  customers: 'Customers',
  suppliers: 'Suppliers',
  products: 'Products',
  collections: 'Collections',
  'manual-entries': 'Manual Entries'
};

const formatEntityLabel = (entityType) => {
  if (!entityType) return 'Records';
  if (ENTITY_LABELS[entityType]) return ENTITY_LABELS[entityType];
  return String(entityType)
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const ExportModal = ({
  isOpen,
  onClose,
  data,
  onExport,
  stats,
  entityType = 'invoices',
  isExporting = false,
  showDateRange = true,
  defaultPreset = 'today',
  initialDateRange
}) => {
  const [exportFormat, setExportFormat] = useState('excel');
  const [exportDateRange, setExportDateRange] = useState({
    startDate: '',
    endDate: '',
    preset: 'today'
  });

  const toLocalYMD = (date) => {
    if (!date) return '';
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  };

  const parseLocalYMD = (dateStr) => {
    if (!dateStr) return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const [year, month, day] = parts;
    return new Date(year, month - 1, day);
  };

  const getPresetDates = (preset) => {
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const [currY, currM, currD] = todayStr.split('-').map(Number);

    const getShiftedYMD = (daysBack) => {
      const d = new Date(Date.UTC(currY, currM - 1, currD - daysBack));
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    switch (preset) {
      case 'today':
        return { startDate: todayStr, endDate: todayStr, preset: 'today' };
      case 'yesterday': {
        const yStr = getShiftedYMD(1);
        return { startDate: yStr, endDate: yStr, preset: 'yesterday' };
      }
      case 'last7Days': {
        return { startDate: getShiftedYMD(6), endDate: todayStr, preset: 'last7Days' };
      }
      case 'thisMonth': {
        const monthStart = `${currY}-${String(currM).padStart(2, '0')}-01`;
        return { startDate: monthStart, endDate: todayStr, preset: 'thisMonth' };
      }
      case 'lastMonth': {
        const lastM = currM === 1 ? 12 : currM - 1;
        const lastMY = currM === 1 ? currY - 1 : currY;
        const lastMonthStart = `${lastMY}-${String(lastM).padStart(2, '0')}-01`;
        const lastDayUtc = new Date(Date.UTC(currY, currM - 1, 0));
        const lastMonthEnd = `${lastDayUtc.getUTCFullYear()}-${String(lastDayUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(lastDayUtc.getUTCDate()).padStart(2, '0')}`;
        return { startDate: lastMonthStart, endDate: lastMonthEnd, preset: 'lastMonth' };
      }
      case 'thisYear': {
        const yearStart = `${currY}-01-01`;
        return { startDate: yearStart, endDate: todayStr, preset: 'thisYear' };
      }
      case 'last30Days': {
        return { startDate: getShiftedYMD(29), endDate: todayStr, preset: 'last30Days' };
      }
      case 'all':
        return { startDate: '', endDate: '', preset: 'all' };
      default:
        return { startDate: '', endDate: '', preset: 'all' };
    }
  };

  // Sync initial date range whenever modal opens
  useEffect(() => {
    if (isOpen) {
      if (initialDateRange && (initialDateRange.startDate || initialDateRange.endDate || initialDateRange.preset)) {
        setExportDateRange(initialDateRange);
      } else if (defaultPreset) {
        setExportDateRange(getPresetDates(defaultPreset));
      }
    }
  }, [isOpen]);

  // Escape keyboard dismissal + body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, isExporting, onClose]);

  const entityDisplayName = formatEntityLabel(entityType);

  const handleExport = () => {
    if (isExporting) return;
    onExport({
      format: exportFormat,
      dateRange: exportDateRange
    });
  };

  const formatTypes = [
    {
      value: 'excel',
      label: 'Excel',
      icon: FileText,
      activeCls: 'border-emerald-500 bg-emerald-500/20',
      iconCls: 'text-emerald-400',
      desc: 'Full data with analysis'
    },
    {
      value: 'pdf',
      label: 'PDF',
      icon: FileText,
      activeCls: 'border-rose-500 bg-rose-500/20',
      iconCls: 'text-rose-400',
      desc: 'Professional report'
    },
    {
      value: 'csv',
      label: 'CSV',
      icon: File,
      activeCls: 'border-blue-500 bg-blue-500/20',
      iconCls: 'text-blue-400',
      desc: 'Simple spreadsheet'
    }
  ];

  const presets = [
    { value: 'today', label: 'Today', icon: '⚡' },
    { value: 'yesterday', label: 'Yesterday', icon: '⏮️' },
    { value: 'last7Days', label: 'Last 7 Days', icon: '⏱️' },
    { value: 'thisMonth', label: 'This Month', icon: '📆' },
    { value: 'lastMonth', label: 'Last Month', icon: '📋' },
    { value: 'thisYear', label: 'This Year', icon: '🗓️' },
    { value: 'last30Days', label: 'Last 30 Days', icon: '⏰' },
    { value: 'all', label: 'All Time', icon: '🌐' }
  ];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 bg-slate-950/75 z-[100] flex items-end sm:items-center justify-center sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Export ${entityDisplayName}`}
          onClick={() => {
            if (!isExporting) onClose();
          }}
        >
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden will-change-[transform,opacity]"
          >
            {/* Sticky Header */}
            <div className="sticky top-0 z-10 bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-4 sm:p-6 text-white">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isExporting}
                    aria-label="Close export dialog"
                    className="p-2 -ml-1 rounded-lg bg-white/15 hover:bg-white/25 text-white min-h-[44px] min-w-[44px] flex items-center justify-center sm:hidden"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="hidden sm:flex p-2.5 bg-white/15 rounded-lg text-white shrink-0">
                    <Download className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-2xl font-bold truncate">Export {entityDisplayName}</h2>
                    <p className="text-emerald-100 text-xs sm:text-sm truncate">
                      Choose format {showDateRange && 'and date range'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isExporting}
                  aria-label="Close dialog"
                  className="hidden sm:flex p-2 hover:bg-white/20 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">

              {/* Format Selection */}
              <div>
                <label className="block text-sm font-semibold text-slate-100 mb-3">Select Export Format</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {formatTypes.map((format) => (
                    <button
                      key={format.value}
                      type="button"
                      onClick={() => setExportFormat(format.value)}
                      className={`relative p-4 rounded-xl border-2 transition-colors ${
                        exportFormat === format.value
                          ? format.activeCls
                          : 'border-slate-700 hover:border-slate-600'
                      }`}
                    >
                      {exportFormat === format.value && (
                        <div className="absolute top-2 right-2">
                          <CheckCircle className={`w-5 h-5 ${format.iconCls}`} />
                        </div>
                      )}
                      <format.icon
                        className={`w-10 h-10 mx-auto mb-2 ${
                          exportFormat === format.value ? format.iconCls : 'text-slate-400'
                        }`}
                      />
                      <div className="text-center">
                        <p className="font-semibold text-slate-100">{format.label}</p>
                        <p className="text-xs text-slate-400 mt-1">{format.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Date Range Presets */}
              {showDateRange && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-slate-100 mb-3">Quick Select Period</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                      {presets.map((preset) => (
                        <motion.button
                          key={preset.value}
                          type="button"
                          onClick={() => setExportDateRange(getPresetDates(preset.value))}
                          className={`p-2.5 sm:p-3 rounded-xl border-2 transition-all flex flex-col items-center justify-center text-center ${
                            exportDateRange.preset === preset.value
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400 shadow-sm shadow-emerald-500/20'
                              : 'border-slate-700/80 hover:border-slate-600 bg-slate-800/40 text-slate-300'
                          }`}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          <div className="text-xl sm:text-2xl mb-1">{preset.icon}</div>
                          <div className="text-xs sm:text-sm font-semibold">{preset.label}</div>
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Date Range */}
                  <div>
                    <label className="block text-sm font-semibold text-slate-100 mb-3">Or Choose Custom Date Range</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-slate-400 mb-2 font-medium">Start Date</label>
                        <div className="relative">
                          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="date"
                            value={exportDateRange.startDate}
                            onChange={(e) =>
                              setExportDateRange({
                                startDate: e.target.value,
                                endDate: exportDateRange.endDate,
                                preset: 'custom'
                              })
                            }
                            className="input pl-10 w-full bg-slate-900 border-slate-700 text-slate-200 focus:border-emerald-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-2 font-medium">End Date</label>
                        <div className="relative">
                          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="date"
                            value={exportDateRange.endDate}
                            onChange={(e) =>
                              setExportDateRange({
                                startDate: exportDateRange.startDate,
                                endDate: e.target.value,
                                preset: 'custom'
                              })
                            }
                            min={exportDateRange.startDate}
                            className="input pl-10 w-full bg-slate-900 border-slate-700 text-slate-200 focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Selected Range Display Feedback */}
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5 text-slate-300">
                      <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs sm:text-sm font-medium">
                        <span className="text-slate-400">Selected Export Scope:</span>{' '}
                        {exportDateRange.preset === 'all' ? (
                          <strong className="text-emerald-400 font-semibold">
                            {entityType === 'debit-notes' || entityType === 'credit-notes'
                              ? 'Complete History (All Time — Multi-Year Supported)'
                              : 'Complete History (All Time · Up to 365 Days)'}
                          </strong>
                        ) : exportDateRange.startDate && exportDateRange.endDate && exportDateRange.startDate === exportDateRange.endDate ? (
                          <strong className="text-emerald-400 font-semibold">
                            Single Day · {formatDate(parseLocalYMD(exportDateRange.startDate))}
                          </strong>
                        ) : exportDateRange.startDate && exportDateRange.endDate ? (
                          <strong className="text-emerald-400 font-semibold">
                            {formatDate(parseLocalYMD(exportDateRange.startDate))} — {formatDate(parseLocalYMD(exportDateRange.endDate))}
                          </strong>
                        ) : exportDateRange.startDate ? (
                          <strong className="text-emerald-400 font-semibold">
                            From {formatDate(parseLocalYMD(exportDateRange.startDate))}
                          </strong>
                        ) : exportDateRange.endDate ? (
                          <strong className="text-emerald-400 font-semibold">
                            Until {formatDate(parseLocalYMD(exportDateRange.endDate))}
                          </strong>
                        ) : (
                          <span className="text-amber-400">No date bounds specified</span>
                        )}
                      </span>
                    </div>
                    {exportDateRange.preset && exportDateRange.preset !== 'custom' && (
                      <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hidden sm:inline-block">
                        Preset: {presets.find(p => p.value === exportDateRange.preset)?.label || exportDateRange.preset}
                      </span>
                    )}
                  </motion.div>
                </>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="sticky bottom-0 bg-slate-950/90 px-4 sm:px-6 py-3.5 sm:py-4 grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isExporting}
                className="btn btn-secondary min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={isExporting}
                className="btn btn-primary bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border-0 flex items-center justify-center gap-2 sm:px-6 min-h-[44px] disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Exporting...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Export {exportFormat.toUpperCase()}
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default ExportModal;
