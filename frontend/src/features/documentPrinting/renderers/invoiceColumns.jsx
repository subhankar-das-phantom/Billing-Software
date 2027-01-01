/**
 * Canonical Invoice Columns & Batch Grouping Definitions
 * Single Source of Truth for Screen Preview, Print Dialog & Browser Print
 * Bharat Enterprise Billing System
 */

import React from 'react';

/**
 * Groups batch allocations by unique `${displayName}|${expiryStr}`.
 * Combines quantities into a sum or '+' joined list.
 */
export const getBatchGroups = (allocations) => {
  if (!Array.isArray(allocations) || allocations.length === 0) return [];
  const groupsMap = allocations.reduce((acc, alloc) => {
    const displayName = alloc.batchNo && alloc.batchNo !== 'UNNAMED' ? alloc.batchNo : 'No Batch #';
    let expiryStr = '-';
    if (alloc.expiryDate) {
      if (typeof alloc.expiryDate === 'string' && /^\d{2}\/\d{2}$/.test(alloc.expiryDate.trim())) {
        expiryStr = alloc.expiryDate.trim();
      } else {
        const d = new Date(alloc.expiryDate);
        if (!Number.isNaN(d.getTime())) {
          expiryStr = d.toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' });
        }
      }
    }

    const key = `${displayName}|${expiryStr}`;
    if (!acc[key]) {
      acc[key] = { name: displayName, expiry: expiryStr, qtys: [] };
    }
    acc[key].qtys.push(Number(alloc.quantity) || 0);
    return acc;
  }, {});
  return Object.values(groupsMap);
};

const formatInrNum = (n) =>
  (Number(n) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const DEFAULT_INVOICE_COLUMNS = [
  'qty', 'free', 'productName', 'hsn', 'batchNo',
  'expiry', 'mrp', 'rate', 'disc', 'net',
  'gst', 'amount'
];

export const REQUIRED_INVOICE_COLUMNS = new Set(['productName', 'amount']);

/**
 * 12 Authoritative Invoice Columns Definition
 */
export const ALL_INVOICE_COLUMNS = [
  {
    key: 'qty',
    label: 'Qty',
    width: '4%',
    align: 'center',
    render: (item) => item.quantitySold ?? item.quantity ?? 0
  },
  {
    key: 'free',
    label: 'Fr',
    width: '3%',
    align: 'center',
    render: (item) => item.freeQuantity || 0
  },
  {
    key: 'productName',
    label: 'Product Name',
    width: '33%',
    align: 'left',
    render: (item) => {
      const name = item.product?.productName ?? item.productName ?? item.product?.name ?? item.name ?? '-';
      return item.pack ? (
        <span>
          {name} <span className="font-normal text-gray-600">({item.pack})</span>
        </span>
      ) : name;
    }
  },
  {
    key: 'hsn',
    label: 'HSN',
    width: '7%',
    align: 'center',
    render: (item) => item.product?.hsnCode ?? item.hsnCode ?? item.hsn ?? '-'
  },
  {
    key: 'batchNo',
    label: 'Batch',
    width: '10%',
    align: 'center',
    render: (item, { enableBatchTracking = false } = {}) => {
      if (enableBatchTracking && item.batchAllocations?.length > 0) {
        const groups = getBatchGroups(item.batchAllocations);
        if (groups.length > 0) {
          return (
            <div className="flex flex-col gap-0.5">
              {groups.map((g, idx) => {
                const displayQty = g.name === 'No Batch #' ? g.qtys.join('+') : g.qtys.reduce((sum, q) => sum + q, 0);
                return (
                  <span key={idx} className="whitespace-nowrap">
                    {g.name} ({displayQty})
                  </span>
                );
              })}
            </div>
          );
        }
      }
      const bNo = item.product?.batchNo ?? item.batchNumber ?? item.batchNo;
      return bNo && bNo !== 'UNNAMED' ? bNo : 'No Batch #';
    }
  },
  {
    key: 'expiry',
    label: 'Expiry',
    width: '7%',
    align: 'center',
    render: (item, { enableBatchTracking = false } = {}) => {
      if (enableBatchTracking && item.batchAllocations?.length > 0) {
        const groups = getBatchGroups(item.batchAllocations);
        if (groups.length > 0) {
          return (
            <div className="flex flex-col gap-0.5">
              {groups.map((g, idx) => (
                <span key={idx} className="whitespace-nowrap">{g.expiry}</span>
              ))}
            </div>
          );
        }
      }
      const expiryRaw = item.product?.expiryDate ?? item.expiryDate ?? null;
      if (!expiryRaw) return '-';
      if (typeof expiryRaw === 'string' && /^\d{2}\/\d{2}$/.test(expiryRaw.trim())) {
        return expiryRaw.trim();
      }
      const d = new Date(expiryRaw);
      return !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' }) : '-';
    }
  },
  {
    key: 'mrp',
    label: 'MRP',
    width: '8%',
    align: 'right',
    render: (item) => {
      const mrp = item.product?.newMRP ?? item.mrp ?? item.newMRP;
      return mrp != null && Number(mrp) > 0 ? formatInrNum(mrp) : '-';
    }
  },
  {
    key: 'rate',
    label: 'Rate',
    width: '7%',
    align: 'right',
    render: (item) => formatInrNum(item.ratePerUnit ?? item.rate)
  },
  {
    key: 'disc',
    label: 'Disc%',
    width: '5%',
    align: 'center',
    render: (item) => `${item.schemeDiscount ?? item.discountPercentage ?? 0}%`
  },
  {
    key: 'net',
    label: 'Net',
    width: '7%',
    align: 'right',
    render: (item) => {
      const rate = Number(item.ratePerUnit ?? item.rate) || 0;
      const gst = Number(item.product?.gstPercentage ?? item.gstPercentage ?? item.gstRate) || 0;
      const net = item.netRate != null ? Number(item.netRate) : (rate * (1 + gst / 100));
      return formatInrNum(net);
    }
  },
  {
    key: 'gst',
    label: 'GST%',
    width: '4%',
    align: 'center',
    render: (item) => `${item.product?.gstPercentage ?? item.gstPercentage ?? item.gstRate ?? 0}%`
  },
  {
    key: 'amount',
    label: 'Amount',
    width: '9%',
    align: 'right',
    render: (item) => {
      const qty = Number(item.quantitySold ?? item.quantity) || 0;
      const rate = Number(item.ratePerUnit ?? item.rate) || 0;
      const disc = Number(item.schemeDiscount ?? item.discountPercentage) || 0;
      const gst = Number(item.product?.gstPercentage ?? item.gstPercentage ?? item.gstRate) || 0;
      const fallbackTaxable = item.taxableAmount != null ? Number(item.taxableAmount) : qty * rate * (1 - disc / 100);
      const fallbackTotal = item.gstAmount != null ? fallbackTaxable + Number(item.gstAmount) : fallbackTaxable * (1 + gst / 100);
      const amt = item.totalAmount != null ? item.totalAmount : (item.amount != null ? item.amount : fallbackTotal);
      return formatInrNum(amt);
    }
  }
];

/**
 * Resolves active column objects in canonical ALL_INVOICE_COLUMNS order from either:
 * - An array of column key strings (self-heals previously appended/out-of-order preferences)
 * - An array of column objects
 * - Undefined / null (defaults to all columns)
 * Dynamically redistributes unused width into productName so columns always sum to 100%.
 */
export function resolveActiveColumns(columnsInput, { enableBatchTracking = false } = {}) {
  let resolved = ALL_INVOICE_COLUMNS;

  if (Array.isArray(columnsInput) && columnsInput.length > 0) {
    if (typeof columnsInput[0] === 'string') {
      const selectedSet = new Set(columnsInput);
      const ordered = ALL_INVOICE_COLUMNS.filter(c => selectedSet.has(c.key));
      resolved = ordered.length > 0 ? ordered : ALL_INVOICE_COLUMNS;
    } else if (typeof columnsInput[0] === 'object' && columnsInput[0]?.key) {
      resolved = columnsInput;
    }
  }

  // Redistribute hidden columns' percentage widths into productName (or distribute evenly if hidden)
  const numericWidths = resolved.map((col) => parseFloat(col.width) || 0);
  const sumWidth = numericWidths.reduce((s, w) => s + w, 0);
  const productIdx = resolved.findIndex((c) => c.key === 'productName');

  return resolved.map((col, idx) => {
    let computedWidth = col.width;
    if (sumWidth > 0 && Math.abs(100 - sumWidth) > 0.1) {
      if (productIdx >= 0 && idx === productIdx) {
        computedWidth = `${Math.max(10, Math.round((numericWidths[idx] + (100 - sumWidth)) * 10) / 10)}%`;
      } else if (productIdx < 0) {
        computedWidth = `${Math.round(((numericWidths[idx] / sumWidth) * 100) * 10) / 10}%`;
      }
    }
    return {
      ...col,
      width: computedWidth,
      renderCell: (item) => col.render(item, { enableBatchTracking })
    };
  });
}
