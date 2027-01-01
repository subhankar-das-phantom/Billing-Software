import { Request, Response, NextFunction } from 'express';
import { once } from 'events';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import StockMovement from '../models/StockMovement';
import Batch from '../models/Batch';
import { stockMovementService } from '../services/stockMovementService';
import { parseISTDateBoundary } from '../utils/paiseMath';
import { ExportDefinition, ExportColumn } from '../utils/export/types';
import { buildPDF } from '../utils/export/pdf';
import { formatValue, sanitizeFilename } from '../utils/export/helpers';

const Admin = require('../models/Admin');
import getTenantId from '../utils/getTenantId';

const CSV_MAX_ROWS = Math.max(1000, parseInt(process.env.STOCK_MOVEMENT_EXPORT_CSV_MAX_ROWS || '250000', 10) || 250000);
const EXCEL_MAX_ROWS = Math.max(1000, parseInt(process.env.STOCK_MOVEMENT_EXPORT_EXCEL_MAX_ROWS || '50000', 10) || 50000);
const PDF_MAX_ROWS = Math.max(100, parseInt(process.env.STOCK_MOVEMENT_EXPORT_PDF_MAX_ROWS || '2000', 10) || 2000);

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const NUMERIC_FORMATS = new Set(['number', 'currency', 'integer']);
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

interface AuthRequest extends Request {
  user?: any;
  admin?: any;
  userRole?: string;
  userModel?: string;
}

interface StockMovementExportRow {
  dateTime: Date | string;
  type: string;
  voucherNumber: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  rate: number;
  totalValue: number;
  operator: string;
  referenceType: string;
}

const TYPE_LABELS: Record<string, string> = {
  PURCHASE: 'Purchase In',
  PURCHASE_RETURN: 'Purchase Return',
  PURCHASE_RETURN_REVERSAL: 'Purchase Return Reversal',
  PURCHASE_CANCELLATION: 'Purchase Cancellation',
  PURCHASE_EDIT_REVERSAL: 'Purchase Edit Reversal',
  SALE: 'Sale Out',
  SALE_RETURN: 'Sale Return',
  SALE_RETURN_REVERSAL: 'Sale Return Reversal',
  SALE_REVERSAL: 'Sale Reversal',
  OPENING_STOCK: 'Opening Stock',
  MANUAL_ADJUSTMENT_IN: 'Adjustment In',
  MANUAL_ADJUSTMENT_OUT: 'Adjustment Out'
};

const INFLOW_TYPES = new Set([
  'PURCHASE',
  'OPENING_STOCK',
  'MANUAL_ADJUSTMENT_IN',
  'SALE_RETURN',
  'SALE_REVERSAL',
  'PURCHASE_RETURN_REVERSAL'
]);

const sanitizeSpreadsheetText = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  const str = String(val);
  return FORMULA_TRIGGER_RE.test(str) ? `'${str}` : str;
};

const escapeCsvCell = (val: unknown, isNumeric = false): string => {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  if (!isNumeric && FORMULA_TRIGGER_RE.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const formatDateTimeIST = (dateVal: any): string => {
  if (!dateVal) return '-';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  });
};

const mapMovementToExportRow = (m: any): StockMovementExportRow => {
  const batchNoStr = m.batch?.batchNo || m.batchNumber;
  const displayBatch = batchNoStr && batchNoStr !== 'UNNAMED' ? batchNoStr : '-';
  const expiryDate = m.batch?.expiryDate
    ? new Date(m.batch.expiryDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
    : '-';

  const isInflow = m.direction === 'IN' || (m.direction ? false : INFLOW_TYPES.has(m.type));
  const absQty = Math.abs(m.quantity || 0);
  const signedQty = isInflow ? absQty : -absQty;

  return {
    dateTime: m.createdAt ? new Date(m.createdAt) : '',
    type: TYPE_LABELS[m.type] || m.type || 'Movement',
    voucherNumber: m.voucher?.number || m.referenceId || '-',
    productName: m.product?.productName || m.productName || 'General Product',
    batchNo: displayBatch,
    expiryDate,
    quantity: signedQty,
    rate: m.rate || 0,
    totalValue: m.totalValue ?? Math.abs(absQty * (m.rate || 0)),
    operator: m.createdBy?.name || 'System',
    referenceType: m.referenceType || '-'
  };
};

export const getStockMovements = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);

    if (!tenantId) {
      res.status(401).json({ success: false, message: 'Not authorized - no tenant context' });
      return;
    }

    const {
      productId,
      batchId,
      batchNo,
      type,
      referenceType,
      referenceId,
      dateFrom,
      dateTo,
      groupBy = 'none',
      page = '1',
      limit = '20'
    } = req.query;

    const parsedPage = Math.max(1, parseInt(page as string, 10) || 1);
    const parsedLimit = Math.max(1, parseInt(limit as string, 10) || 20);
    const safeLimit = Math.min(parsedLimit, 100);
    const resolvedGroupBy = String(groupBy) === 'voucher' ? 'voucher' : 'none';

    const result = await stockMovementService.getStockMovements(
      tenantId,
      {
        productId: productId as string,
        batchId: (batchId || batchNo) as string,
        batchNo: (batchNo || batchId) as string,
        type: type as string,
        referenceType: referenceType as string,
        referenceId: referenceId as string,
        dateFrom: dateFrom as string,
        dateTo: dateTo as string,
        groupBy: resolvedGroupBy
      },
      parsedPage,
      safeLimit
    );

    res.status(200).json({
      success: true,
      data: result.data,
      groupBy: result.groupBy,
      pagination: result.pagination
    });
  } catch (error: any) {
    next(error);
  }
};

export const exportStockMovements = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      res.status(401).json({ success: false, message: 'Not authorized - no tenant context' });
      return;
    }

    const format = String(req.query.format || 'excel').toLowerCase();
    if (!['csv', 'excel', 'pdf'].includes(format)) {
      res.status(400).json({
        success: false,
        message: 'Invalid export format. Supported: excel, csv, pdf'
      });
      return;
    }

    const { productId, batchId, batchNo, type, referenceType, dateFrom, dateTo } = req.query;
    const filterObj = {
      productId: productId as string,
      batchId: (batchId || batchNo) as string,
      batchNo: (batchNo || batchId) as string,
      type: type as string,
      referenceType: referenceType as string,
      dateFrom: dateFrom as string,
      dateTo: dateTo as string
    };

    // Fast pre-flight count check to enforce format-specific memory/row caps BEFORE streaming
    const probe = await stockMovementService.getStockMovements(tenantId, { ...filterObj, groupBy: 'none' }, 1, 1);
    const totalCount = probe.pagination.total || 0;
    if (totalCount === 0) {
      res.status(404).json({ success: false, message: 'No stock movements found matching criteria for export' });
      return;
    }

    const formatCap = format === 'csv' ? CSV_MAX_ROWS : format === 'excel' ? EXCEL_MAX_ROWS : PDF_MAX_ROWS;
    if (totalCount > formatCap) {
      res.status(413).json({
        success: false,
        message: `Export exceeds maximum ${format.toUpperCase()} limit (${formatCap.toLocaleString('en-IN')} rows; matched ${totalCount.toLocaleString('en-IN')}). Narrow the date range or export as CSV.`
      });
      return;
    }

    const columns: ExportColumn<StockMovementExportRow>[] = [
      { key: 'dateTime', header: 'Date & Time', width: 22, align: 'center', format: 'datetime' },
      { key: 'type', header: 'Movement Type', width: 20, align: 'center' },
      { key: 'voucherNumber', header: 'Voucher #', width: 18, align: 'center' },
      { key: 'productName', header: 'Product Name', width: 26 },
      { key: 'batchNo', header: 'Batch #', width: 14, align: 'center' },
      { key: 'expiryDate', header: 'Expiry Date', width: 13, align: 'center' },
      { key: 'quantity', header: 'Qty Change', width: 12, align: 'center', format: 'number' },
      { key: 'rate', header: 'Unit Rate', width: 13, format: 'currency' },
      { key: 'totalValue', header: 'Total Value', width: 15, format: 'currency' },
      { key: 'operator', header: 'Operator', width: 15, align: 'center' }
    ];

    let baseFilename = 'Inventory_Ledger';
    if (type) baseFilename += `_${type}`;
    const dateStr = new Date(Date.now() + IST_OFFSET_MS).toISOString().split('T')[0];
    baseFilename += `_${dateStr}`;
    const filename = sanitizeFilename(baseFilename);

    // 1. Streaming CSV in bounded 500-row batches (zero 50k RAM buffer, with drain backpressure & disconnect abort)
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      res.write('\uFEFF');
      res.write(columns.map((c) => escapeCsvCell(c.header, false)).join(',') + '\r\n');

      let aborted = false;
      res.on('close', () => {
        aborted = true;
      });

      const BATCH_SIZE = 500;
      const totalPages = Math.ceil(totalCount / BATCH_SIZE);
      for (let p = 1; p <= totalPages; p += 1) {
        if (aborted) break;
        const chunk = await stockMovementService.getStockMovements(tenantId, { ...filterObj, groupBy: 'none' }, p, BATCH_SIZE);
        for (const m of chunk.data || []) {
          if (aborted) break;
          const row = mapMovementToExportRow(m);
          const line = columns
            .map((col) => {
              const raw = (row as any)[col.key];
              const isNum = NUMERIC_FORMATS.has(col.format || '');
              const formatted = col.format === 'datetime' ? formatDateTimeIST(raw) : formatValue(raw, col.format);
              return escapeCsvCell(formatted, isNum);
            })
            .join(',');
          if (!res.write(line + '\r\n')) {
            await once(res, 'drain');
          }
        }
      }

      if (!aborted) res.end();
      return;
    }

    // 2. Streaming Excel via WorkbookWriter in bounded 500-row batches (zero OOM on 50k rows)
    if (format === 'excel') {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);

      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: res,
        useStyles: true,
        useSharedStrings: false
      });
      const sheet = workbook.addWorksheet('Inventory Ledger');
      sheet.columns = columns.map((col) => ({
        header: col.header,
        key: col.key,
        width: col.width || 16
      }));

      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E40AF' }
      };
      headerRow.commit();

      let aborted = false;
      res.on('close', () => {
        aborted = true;
      });

      const BATCH_SIZE = 500;
      const totalPages = Math.ceil(totalCount / BATCH_SIZE);
      for (let p = 1; p <= totalPages; p += 1) {
        if (aborted) break;
        const chunk = await stockMovementService.getStockMovements(tenantId, { ...filterObj, groupBy: 'none' }, p, BATCH_SIZE);
        for (const m of chunk.data || []) {
          if (aborted) break;
          const row = mapMovementToExportRow(m);
          const excelRow: Record<string, any> = {};
          for (const col of columns) {
            const val = (row as any)[col.key];
            if (col.format === 'datetime') {
              excelRow[col.key] = formatDateTimeIST(val);
            } else if (NUMERIC_FORMATS.has(col.format || '')) {
              excelRow[col.key] = Number(val) || 0;
            } else {
              excelRow[col.key] = sanitizeSpreadsheetText(val);
            }
          }
          sheet.addRow(excelRow).commit();
        }
      }

      if (!aborted) {
        sheet.commit();
        await workbook.commit();
      }
      return;
    }

    // 3. Capped PDF Export (<= PDF_MAX_ROWS = 2,000 rows strictly enforced above)
    const [result, admin] = await Promise.all([
      stockMovementService.getStockMovements(tenantId, { ...filterObj, groupBy: 'none' }, 1, PDF_MAX_ROWS),
      Admin.findById(tenantId).select('firmName').lean()
    ]);

    const dataRows: StockMovementExportRow[] = (result.data || []).map(mapMovementToExportRow);
    const firmName = admin?.firmName || 'Bharat Enterprise';
    const generatedBy =
      req.user?.name || req.user?.employeeName || req.user?.adminName || req.user?.username || 'User';

    let totalInflowUnits = 0;
    let totalOutflowUnits = 0;
    let totalTurnoverVal = 0;
    const uniqueProducts = new Set<string>();
    const uniqueBatches = new Set<string>();

    for (const r of dataRows) {
      if (r.quantity >= 0) totalInflowUnits += r.quantity;
      else totalOutflowUnits += Math.abs(r.quantity);
      totalTurnoverVal += r.totalValue;
      if (r.productName) uniqueProducts.add(r.productName);
      if (r.batchNo && r.batchNo !== '-') uniqueBatches.add(r.batchNo);
    }

    const filters: Record<string, string> = {};
    if (type) filters['Movement Type'] = String(type);
    if (batchId || batchNo) filters['Batch'] = String(batchId || batchNo);
    if (dateFrom) filters['From Date'] = String(dateFrom);
    if (dateTo) filters['To Date'] = String(dateTo);

    const exportDefinition: ExportDefinition<StockMovementExportRow> = {
      title: 'Inventory Movement Ledger Report',
      filename,
      columns,
      dataRows,
      metadata: {
        firmName,
        generatedBy,
        generatedAt: new Date(),
        filters
      },
      summary: [
        { label: 'Total Movement Records', value: dataRows.length, format: 'integer' },
        { label: 'Total Stock Inflow Units (+)', value: totalInflowUnits, format: 'integer' },
        { label: 'Total Stock Outflow Units (-)', value: totalOutflowUnits, format: 'integer' },
        { label: 'Total Transaction Valuation', value: totalTurnoverVal, format: 'currency' },
        { label: 'Unique Products Involved', value: uniqueProducts.size, format: 'integer' },
        { label: 'Unique Batches Involved', value: uniqueBatches.size, format: 'integer' }
      ]
    };

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    buildPDF(exportDefinition, res);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    next(error);
  }
};
