import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  RotateCcw,
  Package,
  Hash,
  Loader2,
  AlertTriangle,
  CheckCircle,
  FileText,
  Calculator,
  Layers
} from 'lucide-react';
import { invoiceService } from '../../services/invoices/invoiceService';
import { creditNoteService } from '../../services/credits/creditNoteService';
import { productService } from '../../services/products/productService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { CreditNoteCreatePageSkeleton } from './CreditNoteCreatePageSkeleton';
import { useToast } from '../../contexts/ToastContext';
import { useSWR, useFirstVisit, invalidateCachePattern } from '../../hooks';
import RefreshIndicator from '../../components/Common/Feedback/RefreshIndicator';

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 24 }
  }
};

export default function CreditNoteCreatePage() {
  const { id: invoiceId } = useParams();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const isFirstVisit = useFirstVisit('credit-note-create');

  const isInitialized = useRef(false);

  const [invoice, setInvoice] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [existingReturns, setExistingReturns] = useState({});
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 1. Fetch Invoice
  const { data: invoiceData, isLoading: invLoading, isValidating: isInvValidating, error: invError } = useSWR(
    invoiceId ? `invoice-${invoiceId}` : null,
    () => invoiceService.getInvoice(invoiceId, false)
  );

  // 2. Fetch Credit Notes for Invoice
  const { data: creditNotesData, isLoading: cnLoading, isValidating: isCnValidating } = useSWR(
    invoiceId ? `credit-notes-invoice-${invoiceId}` : null,
    () => creditNoteService.getCreditNotesByInvoice(invoiceId).catch(() => ({ returnSummary: {} }))
  );

  const loading = invLoading || cnLoading || (invoiceData?.invoice && !isInitialized.current);
  const isValidating = isInvValidating || isCnValidating;

  useEffect(() => {
    if (invError) {
      error('Failed to load invoice data');
      navigate('/invoices');
      return;
    }

    if (invoiceData?.invoice && creditNotesData && !isInitialized.current) {
      isInitialized.current = true;
      setInvoice(invoiceData.invoice);
      const returnSummary = creditNotesData.returnSummary || {};
      setExistingReturns(returnSummary);

      const initializeItems = async () => {
        try {
          const items = await Promise.all(invoiceData.invoice.items.map(async item => {
            const productKey = item.product._id?.toString() || item.product._id;
            const itemKey = item._id?.toString() || item._id;
            const batchAllocation = item.batchAllocations?.[0];
            const alreadyReturned = returnSummary[itemKey]?.totalReturned || returnSummary[productKey]?.totalReturned || 0;
            const maxReturnable = Math.max(0, item.quantitySold - alreadyReturned);

            return {
              invoiceItemId: item._id,
              productId: item.product._id,
              batchId: batchAllocation?.batchId,
              batchNo: batchAllocation?.batchNo || item.product.batchNo,
              productName: item.product.productName,
              quantitySold: item.quantitySold,
              alreadyReturned,
              maxReturnable,
              quantityReturned: 0,
              rate: item.ratePerUnit,
              schemeDiscount: Number(item.schemeDiscount) || 0,
              gstPercent: item.product.gstPercentage
            };
          }));

          setReturnItems(items);
        } catch (err) {
          console.error('Failed to initialize return items:', err);
          error('Failed to initialize return items');
        }
      };

      initializeItems();
    }
  }, [invoiceData, creditNotesData, invError, navigate, error]);

  const updateReturnQty = (index, qty) => {
    const parsed = parseInt(qty) || 0;
    setReturnItems(prev => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        quantityReturned: Math.min(Math.max(0, parsed), updated[index].maxReturnable)
      };
      return updated;
    });
  };

  const isIGST = Boolean(invoice?.isIGST || (Number(invoice?.totals?.totalIGST) || 0) > 0);

  const calculateReturnAmounts = () => {
    const r2 = (n) => {
      const num = Number(n);
      if (!Number.isFinite(num)) return 0;
      const v = Math.sign(num) * Math.round((Math.abs(num) + 1e-10) * 100) / 100;
      return Object.is(v, -0) ? 0 : v;
    };

    let totalTaxable = 0;
    let totalGST = 0;
    let totalCGST = 0;
    let totalSGST = 0;
    let totalIGST = 0;
    let rawNetTotal = 0;

    for (const item of returnItems) {
      if (item.quantityReturned <= 0) continue;
      const base = r2((Number(item.rate) || 0) * item.quantityReturned);
      const disc = r2((base * (Number(item.schemeDiscount) || 0)) / 100);
      const taxable = r2(base - disc);
      const gst = r2((taxable * (Number(item.gstPercent) || 0)) / 100);
      const cgst = isIGST ? 0 : r2(gst / 2);
      const sgst = isIGST ? 0 : r2(gst - cgst);
      const igst = isIGST ? gst : 0;

      totalTaxable += taxable;
      totalGST += gst;
      totalCGST += cgst;
      totalSGST += sgst;
      totalIGST += igst;
      rawNetTotal += r2(taxable + gst);
    }

    const roundedRawNet = r2(rawNetTotal);
    const netTotal = Math.round(roundedRawNet);
    const roundOff = r2(netTotal - roundedRawNet);

    return {
      totalTaxable: r2(totalTaxable),
      totalGST: r2(totalGST),
      totalCGST: r2(totalCGST),
      totalSGST: r2(totalSGST),
      totalIGST: r2(totalIGST),
      rawNetTotal: roundedRawNet,
      roundOff,
      netTotal
    };
  };

  const returnTotals = calculateReturnAmounts();
  const hasReturns = returnItems.some(i => i.quantityReturned > 0);

  const handleSubmit = async () => {
    if (!hasReturns) {
      error('Select at least one item to return');
      return;
    }

    setSubmitting(true);
    try {
      const items = returnItems
        .filter(i => i.quantityReturned > 0)
        .map(i => ({
          invoiceItemId: i.invoiceItemId,
          productId: i.productId,
          batchId: i.batchId,
          batchNo: i.batchNo,
          quantityReturned: i.quantityReturned
        }));

      const result = await creditNoteService.createCreditNote({
        invoiceId,
        items,
        reason
      });

      success('Credit note created successfully!');
      invalidateCachePattern(`invoice-${invoiceId}`);
      invalidateCachePattern(`credit-notes-invoice-${invoiceId}`);
      invalidateCachePattern('invoices');
      invalidateCachePattern('products');
      invalidateCachePattern('credit-notes');
      // Navigate to the newly created credit note view page
      const creditNoteId = result.creditNote?._id;
      if (creditNoteId) {
        navigate(`/credit-notes/${creditNoteId}`);
      } else {
        navigate(`/invoices/${invoiceId}`);
      }
    } catch (err) {
      error(err.message || 'Failed to create credit note');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <CreditNoteCreatePageSkeleton />;
  if (!invoice) {
    return (
      <div className="glass-card p-12 text-center">
        <p className="text-slate-400 mb-6">Invoice not found</p>
        <Link to="/invoices" className="btn btn-primary">Back to Invoices</Link>
      </div>
    );
  }

  return (
    <>
      <RefreshIndicator isRefreshing={isValidating} />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6"
      >
      {/* Back + header */}
      <motion.div variants={cardVariants} initial={isFirstVisit ? "hidden" : false} animate="visible">
        <Link to={`/invoices/${invoiceId}`} className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-100 transition-colors mb-4">
          <ArrowLeft className="w-4 h-4" />
          Back to Invoice
        </Link>
        <div className="flex items-center gap-3">
          <div className="p-3 bg-amber-500/20 rounded-xl">
            <RotateCcw className="w-8 h-8 text-amber-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-100">Create Credit Note</h1>
            <p className="text-slate-400">Invoice: {invoice.invoiceNumber} · {invoice.customer.customerName}</p>
          </div>
        </div>
      </motion.div>

      {/* Invoice Info */}
      <motion.div variants={cardVariants} initial={isFirstVisit ? "hidden" : false} animate="visible" className="glass-card p-4 bg-slate-800/50">
        <div className="flex flex-wrap gap-6 text-sm">
          <div>
            <span className="text-slate-500">Invoice Date:</span>{' '}
            <span className="text-slate-300">{formatDate(invoice.invoiceDate)}</span>
          </div>
          <div>
            <span className="text-slate-500">Total:</span>{' '}
            <span className="text-emerald-400 font-medium">{formatCurrency(invoice.totals.netTotal)}</span>
          </div>
          <div>
            <span className="text-slate-500">Payment:</span>{' '}
            <span className="text-slate-300">{invoice.paymentType}</span>
          </div>
          {isIGST && (
            <div>
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                IGST · Out-of-State
              </span>
            </div>
          )}
        </div>
      </motion.div>

      {/* Return Items Table */}
      <motion.div variants={cardVariants} initial={isFirstVisit ? "hidden" : false} animate="visible" className="glass-card p-6">
        <h2 className="text-lg font-semibold text-slate-100 mb-4 flex items-center gap-2">
          <Package className="w-5 h-5 text-blue-400" />
          Select Items to Return
        </h2>

        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th className="text-left">Product</th>
                <th className="text-center">Sold Qty</th>
                <th className="text-center">Already Returned</th>
                <th className="text-center">Max Returnable</th>
                <th className="text-center">Return Qty</th>
                <th className="text-right">Return Total</th>
              </tr>
            </thead>
            <tbody>
              {returnItems.map((item, index) => {
                const itemTotal = item.quantityReturned > 0
                  ? (item.rate * item.quantityReturned * (1 + item.gstPercent / 100))
                  : 0;

                return (
                  <motion.tr
                    key={(item.invoiceItemId || item.productId) + (item.batchId || index)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: index * 0.03 }}
                    className={`hover:bg-slate-700/50 transition-colors ${item.maxReturnable === 0 ? 'opacity-50' : ''}`}
                  >
                    <td className="font-medium text-slate-100 text-left">
                        {item.productName}
                        {item.batchNo && (
                          <p className="text-xs text-slate-400 mt-1">
                            Batch: {item.batchNo === 'UNNAMED' ? 'No Batch #' : item.batchNo}
                          </p>
                        )}
                    </td>
                    <td className="text-slate-300 text-center">{item.quantitySold}</td>
                    <td className="text-center">
                      <span className={`text-sm ${item.alreadyReturned > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                        {item.alreadyReturned}
                      </span>
                    </td>
                    <td className="text-slate-300 text-center">{item.maxReturnable}</td>
                    <td className="text-center">
                      <input
                        type="number"
                        value={item.quantityReturned || ''}
                        onChange={(e) => updateReturnQty(index, e.target.value)}
                        className="input w-24 text-center mx-auto"
                        placeholder="0"
                        min="0"
                        max={item.maxReturnable}
                        disabled={item.maxReturnable === 0}
                      />
                    </td>
                    <td className="text-emerald-400 font-medium text-right">
                      {itemTotal > 0 ? formatCurrency(itemTotal) : '—'}
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Return Summary */}
      <motion.div variants={cardVariants} initial={isFirstVisit ? "hidden" : false} animate="visible" className="glass-card p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 bg-accent-500/10 dark:bg-accent-500/15 border border-accent-500/25 dark:border-accent-500/30 rounded-xl text-accent-600 dark:text-accent-400">
            <Calculator className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-semibold text-slate-100">
            Credit Note Summary
          </h2>
        </div>

        <div className="space-y-4">
          <div>
            <label className="label">Reason for Return</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input"
              placeholder="e.g., Damaged goods, Wrong product, Near expiry"
            />
          </div>

          <div className="bg-slate-800/80 rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Taxable Amount:</span>
              <span className="text-slate-200">{formatCurrency(returnTotals.totalTaxable)}</span>
            </div>
            {isIGST ? (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">IGST:</span>
                <span className="text-indigo-300 font-medium">{formatCurrency(returnTotals.totalIGST)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">CGST:</span>
                  <span className="text-slate-200">{formatCurrency(returnTotals.totalCGST)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">SGST:</span>
                  <span className="text-slate-200">{formatCurrency(returnTotals.totalSGST)}</span>
                </div>
              </>
            )}
            {returnTotals.roundOff !== 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Round Off:</span>
                <span className="font-mono text-slate-300">
                  {returnTotals.roundOff >= 0 ? `+₹${returnTotals.roundOff.toFixed(2)}` : `-₹${Math.abs(returnTotals.roundOff).toFixed(2)}`}
                </span>
              </div>
            )}
            <div className="border-t border-slate-700 pt-2 mt-2 flex justify-between text-lg">
              <span className="text-slate-100 font-semibold">Credit Amount:</span>
              <span className="text-emerald-400 font-bold">{formatCurrency(returnTotals.netTotal)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <Link to={`/invoices/${invoiceId}`} className="btn btn-secondary">
              Cancel
            </Link>
            <motion.button
              onClick={handleSubmit}
              disabled={!hasReturns || submitting}
              className="btn btn-primary flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              whileHover={hasReturns ? { scale: 1.02 } : {}}
              whileTap={hasReturns ? { scale: 0.98 } : {}}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle className="w-4 h-4" />
              )}
              Create Credit Note
            </motion.button>
          </div>
        </div>
      </motion.div>
    </motion.div>
    </>
  );
}
