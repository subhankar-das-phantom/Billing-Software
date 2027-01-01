import { motion } from 'framer-motion';
import { Package, Trash2 } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import { round } from '../../utils/calculations';

export default function InvoiceItemMobileCard({
  item,
  index,
  updateItemQuantity,
  removeItem,
  availableStock,
  maxSoldQuantity,
  enableBatchTracking,
  allocationMode,
  openBatchModal
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      layout
      className="glass-card rounded-xl overflow-hidden mb-4 shadow-sm"
    >
      {/* Header: Product Info */}
      <div className="p-4 border-b border-slate-700/60 bg-slate-950/20 dark:bg-slate-950/40">
        <div className="flex justify-between items-start gap-4">
          <div>
            <h3 className="font-semibold text-slate-100 text-base leading-tight flex items-center gap-2 flex-wrap">
              {item.product.productName}
              {item._batchPreview && (
                <span className="text-[10px] bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/20 font-normal">
                  FIFO
                </span>
              )}
            </h3>
            {item.product.hsnCode && (
              <p className="text-xs text-slate-400 mt-1">HSN: {item.product.hsnCode}</p>
            )}
          </div>
          <div className="text-right shrink-0 space-y-1">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/50 text-xs font-medium text-slate-300">
              <Package className="w-3 h-3" />
              Available: {availableStock}
            </span>
            {item.product.newMRP != null && (
              <p className="text-xs text-slate-500 px-1">
                MRP: {formatCurrency(item.product.newMRP)}
              </p>
            )}
          </div>
        </div>
        <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
          <span>
            GST: <span className="text-slate-300 font-medium">{item.product.gstPercentage}%</span> ({formatCurrency(item.gstAmount || 0)})
          </span>
          {enableBatchTracking && (
            <span className="text-emerald-400 text-[11px] bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-mono">
              Batch: {item.product?.batchNo || item.batchNo || 'No Batch #'}
            </span>
          )}
        </div>
        
        {enableBatchTracking && allocationMode === 'MANUAL' && (
          <div className="mt-2">
            <button 
              onClick={() => openBatchModal(index, item)}
              className="text-xs text-blue-400 hover:text-blue-300 underline"
            >
              {item.manualAllocations ? 'Edit Batch Allocation' : 'Select Batches'} 
              {item.manualAllocations && ` (${item.manualAllocations.reduce((s, a) => s + a.quantity, 0)}/${(Number(item.quantitySold) || 0) + (Number(item.freeQuantity) || 0)})`}
            </button>
          </div>
        )}
      </div>

      {/* Body: Inputs */}
      <div className="p-4 space-y-4">
        {/* Row 1: Qty & Free */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Qty</label>
            <input
              type="number"
              value={item.quantitySold}
              onChange={(e) => updateItemQuantity(index, 'quantitySold', e.target.value)}
              onBlur={() => {
                if (item.quantitySold === "" || Number(item.quantitySold) < 1) {
                  updateItemQuantity(index, 'quantitySold', 1);
                }
              }}
              className="input w-full py-2 text-center text-sm"
              min="1"
              max={maxSoldQuantity}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Free Qty</label>
            <input
              type="number"
              value={item.freeQuantity}
              onChange={(e) => updateItemQuantity(index, 'freeQuantity', e.target.value)}
              onBlur={() => {
                if (item.freeQuantity === "" || Number(item.freeQuantity) < 0) {
                  updateItemQuantity(index, 'freeQuantity', 0);
                }
              }}
              className="input w-full py-2 text-center text-sm"
              min="0"
            />
          </div>
        </div>

        {/* Row 2: Base Rate & Discount % (matches desktop Base | Disc % | Net Rate order) */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Base Rate</label>
            <input
              type="number"
              value={item.baseRate}
              onChange={(e) => updateItemQuantity(index, 'baseRate', e.target.value)}
              className="input w-full min-h-[44px] py-2 text-center text-sm font-mono"
              min="0"
              step="0.01"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Discount %</label>
            <input
              type="number"
              value={item.schemeDiscount}
              onChange={(e) => updateItemQuantity(index, 'schemeDiscount', e.target.value)}
              className="input w-full min-h-[44px] py-2 text-center text-sm font-mono"
              min="0"
              max="100"
            />
          </div>
        </div>

        {/* Row 3: Net Rate & Line Total (Base Amount) */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Net Rate</label>
            <input
              type="text"
              inputMode="decimal"
              value={item.netRate !== undefined ? item.netRate : round(item.baseRate * (1 + item.product.gstPercentage / 100), 2)}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '' || /^\d*\.?\d*$/.test(val)) {
                  updateItemQuantity(index, 'netRate', val);
                }
              }}
              onBlur={(e) => {
                const val = parseFloat(e.target.value) || 0;
                updateItemQuantity(index, 'netRate', val.toString());
              }}
              className="input w-full min-h-[44px] py-2 text-center text-sm text-blue-400 font-medium font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Line Total (Base)</label>
            <input
              type="number"
              value={item.baseAmount}
              onChange={(e) => updateItemQuantity(index, 'baseAmount', e.target.value)}
              className="input w-full min-h-[44px] py-2 text-center text-sm text-emerald-400 font-medium font-mono"
              min="0"
              step="0.01"
            />
          </div>
        </div>
      </div>

      {/* Footer: Actions */}
      <div className="p-3 border-t border-slate-700 bg-slate-900/30 flex items-center justify-between">
        <div className="text-xs text-slate-400">
          Total: <span className="text-sm font-semibold text-emerald-400">{formatCurrency(item.totalAmount ?? ((Number(item.baseAmount) || 0) + (Number(item.gstAmount) || 0)))}</span>
        </div>
        <button
          onClick={() => removeItem(index)}
          className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-red-400 hover:text-white hover:bg-red-500 rounded-lg transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove
        </button>
      </div>
    </motion.div>
  );
}
