import type { Request, Response, NextFunction } from 'express';
import ExcelJS from 'exceljs';
import DebitNote from '../models/DebitNote';
import { debitNoteService } from '../services/debitNoteService';
import { ExportColumn, ExportDefinition } from '../utils/export/types';
import { buildPDF } from '../utils/export/pdf';
import { formatValue, sanitizeFilename } from '../utils/export/helpers';
import {
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  parseISTDateBoundary
} from '../utils/paiseMath';

const Admin = require('../models/Admin');
const getTenantId = require('../utils/getTenantId');

// Configurable format-specific caps (resolving historical multi-year register vs resource protection)
const CSV_MAX_ROWS = Math.max(1000, parseInt(process.env.DEBIT_NOTE_EXPORT_CSV_MAX_ROWS || '250000', 10) || 250000);
const EXCEL_MAX_ROWS = Math.max(1000, parseInt(process.env.DEBIT_NOTE_EXPORT_EXCEL_MAX_ROWS || '50000', 10) || 50000);
const PDF_MAX_ROWS = Math.max(100, parseInt(process.env.DEBIT_NOTE_EXPORT_PDF_MAX_ROWS || '2500', 10) || 2500);

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const NUMERIC_FORMATS = new Set(['number', 'currency', 'integer']);
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

interface AuthenticatedRequest extends Request {
  user?: any;
  admin?: any;
}

interface DebitNoteExportRow {
  debitNoteNumber: string;
  debitNoteDate: Date | string;
  financialYear: string;
  purchaseNumber: string;
  supplierInvoiceNumber: string;
  supplierName: string;
  supplierGstin: string;
  itemCount: number;
  taxableAmount: number;
  gstAmount: number;
  netTotal: number;
  reasonCategory: string;
  supplierAcceptanceStatus: string;
  gstReconciliationStatus: string;
  supplierCreditNoteNumber: string;
  status: string;
}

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

const EXPORT_PROJECT_STAGE = {
  $project: {
    debitNoteNumber: 1,
    debitNoteDate: 1,
    financialYear: 1,
    purchaseNumber: 1,
    supplierInvoiceNumber: 1,
    'supplier.name': 1,
    'supplier.gstin': 1,
    itemCount: { $size: { $ifNull: ['$items', []] } },
    'totals.totalTaxable': 1,
    'totals.totalGST': 1,
    'totals.netTotal': 1,
    reasonCategory: 1,
    supplierAcceptanceStatus: 1,
    gstReconciliationStatus: 1,
    supplierCreditNoteNumber: 1,
    status: 1
  }
};

const mapProjectedDocToExportRow = (dn: any): DebitNoteExportRow => ({
  debitNoteNumber: dn.debitNoteNumber || '',
  debitNoteDate: dn.debitNoteDate ? new Date(dn.debitNoteDate) : '',
  financialYear: dn.financialYear || '-',
  purchaseNumber: dn.purchaseNumber || '-',
  supplierInvoiceNumber: dn.supplierInvoiceNumber || '-',
  supplierName: dn.supplier?.name || 'Unknown Supplier',
  supplierGstin: dn.supplier?.gstin || '-',
  itemCount: Number(dn.itemCount) || 0,
  taxableAmount: Number(dn.totals?.totalTaxable) || 0,
  gstAmount: Number(dn.totals?.totalGST) || 0,
  netTotal: Number(dn.totals?.netTotal) || 0,
  reasonCategory: dn.reasonCategory || 'OTHER',
  supplierAcceptanceStatus: dn.supplierAcceptanceStatus || 'PENDING',
  gstReconciliationStatus: dn.gstReconciliationStatus || 'NOT_APPLICABLE',
  supplierCreditNoteNumber: dn.supplierCreditNoteNumber || '-',
  status: dn.status || 'ISSUED'
});

export const exportDebitNotes = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const tenantId = getTenantId(req);
    const format = String(req.query.format || 'excel').toLowerCase();
    const { startDate, endDate, status, supplierId, purchaseId, reasonCategory, search } = req.query;

    if (!['csv', 'excel', 'pdf'].includes(format)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid export format. Supported: excel, csv, pdf'
      });
    }

    if (startDate && endDate) {
      const start = parseISTDateBoundary(startDate, false);
      const end = parseISTDateBoundary(endDate, true);
      if (start && end && start > end) {
        return res.status(400).json({
          success: false,
          message: 'startDate must be before or equal to endDate'
        });
      }
    }

    // 100% UI-to-Export parity via shared query builder
    const query = await debitNoteService.buildDebitNoteListQuery(tenantId, {
      status: status ? String(status) : undefined,
      supplierId: supplierId ? String(supplierId) : undefined,
      purchaseId: purchaseId ? String(purchaseId) : undefined,
      reasonCategory: reasonCategory ? String(reasonCategory) : undefined,
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined,
      search: search ? String(search) : undefined
    });

    const totalMatching = await DebitNote.countDocuments(query);
    if (totalMatching === 0) {
      return res.status(404).json({
        success: false,
        message: 'No debit notes found for export matching the criteria'
      });
    }

    const columns: ExportColumn<DebitNoteExportRow>[] = [
      { key: 'debitNoteNumber', header: 'Debit Note #', width: 19, align: 'center' },
      { key: 'debitNoteDate', header: 'Date', width: 13, align: 'center', format: 'date' },
      { key: 'financialYear', header: 'FY', width: 10, align: 'center' },
      { key: 'purchaseNumber', header: 'Purchase #', width: 16, align: 'center' },
      { key: 'supplierInvoiceNumber', header: 'Supplier Bill #', width: 15, align: 'center' },
      { key: 'supplierName', header: 'Supplier Name', width: 26 },
      { key: 'supplierGstin', header: 'Supplier GSTIN', width: 17, align: 'center' },
      { key: 'itemCount', header: 'Items', width: 8, align: 'center', format: 'integer' },
      { key: 'taxableAmount', header: 'Taxable Amt', width: 14, format: 'currency' },
      { key: 'gstAmount', header: 'GST Amt', width: 13, format: 'currency' },
      { key: 'netTotal', header: 'Net Debit Total', width: 15, format: 'currency' },
      { key: 'reasonCategory', header: 'Reason', width: 14, align: 'center' },
      { key: 'supplierAcceptanceStatus', header: 'Supplier Acceptance', width: 16, align: 'center' },
      { key: 'gstReconciliationStatus', header: 'GST Reconcil.', width: 18, align: 'center' },
      { key: 'supplierCreditNoteNumber', header: 'Supplier CN #', width: 15, align: 'center' },
      { key: 'status', header: 'Status', width: 12, align: 'center' }
    ];

    let baseFilename = 'Purchase_Return_Debit_Notes';
    if (status && status !== 'all') baseFilename += `_${String(status)}`;
    const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    baseFilename += `_${dateStr}`;
    const filename = sanitizeFilename(baseFilename);

    // ─── STREAMING CSV (Projected cursor, constant memory, abort-safe) ───
    if (format === 'csv') {
      if (totalMatching > CSV_MAX_ROWS) {
        return res.status(400).json({
          success: false,
          message: `CSV export exceeds maximum supported size of ${CSV_MAX_ROWS.toLocaleString('en-IN')} rows. Please apply narrower filters.`
        });
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);

      const headerLine = columns.map((c) => escapeCsvCell(c.header, false)).join(',');
      res.write(`\uFEFF${headerLine}\r\n`);

      const cursor = DebitNote.aggregate([
        { $match: query },
        { $sort: { debitNoteDate: -1, _id: -1 } },
        EXPORT_PROJECT_STAGE
      ])
        .allowDiskUse(true)
        .cursor({ batchSize: 500 });

      let aborted = false;
      const onClose = () => {
        aborted = true;
        cursor.close().catch(() => {});
      };
      res.on('close', onClose);

      try {
        for await (const doc of cursor as any) {
          if (aborted) break;
          const row = mapProjectedDocToExportRow(doc);
          const line = columns
            .map((col) => {
              const rawValue = row[col.key as keyof DebitNoteExportRow];
              const isNumeric = Boolean(
                col.format &&
                NUMERIC_FORMATS.has(col.format) &&
                typeof rawValue === 'number' &&
                Number.isFinite(rawValue)
              );
              let formatted: string;
              if (col.format === 'integer' && isNumeric) {
                formatted = String(Math.round(rawValue as number));
              } else if (col.format === 'number' && isNumeric) {
                formatted = Number.isInteger(rawValue) ? String(rawValue) : (rawValue as number).toFixed(2);
              } else {
                formatted = col.format ? formatValue(rawValue, col.format) : formatValue(rawValue);
              }
              return escapeCsvCell(formatted, isNumeric);
            })
            .join(',');

          if (!res.write(`${line}\r\n`)) {
            await new Promise<void>((resolve) => {
              if (aborted) return resolve();
              const finish = () => {
                res.off('drain', finish);
                res.off('close', finish);
                resolve();
              };
              res.once('drain', finish);
              res.once('close', finish);
            });
            if (aborted) break;
          }
        }
      } finally {
        res.off('close', onClose);
        await cursor.close().catch(() => {});
      }

      if (!aborted) res.end();
      return;
    }

    // Check format caps
    if (format === 'excel' && totalMatching > EXCEL_MAX_ROWS) {
      return res.status(400).json({
        success: false,
        message: `Excel export supports up to ${EXCEL_MAX_ROWS.toLocaleString('en-IN')} rows (matched ${totalMatching.toLocaleString('en-IN')}). Narrow your date filter or export as streaming CSV.`
      });
    }

    if (format === 'pdf' && totalMatching > PDF_MAX_ROWS) {
      return res.status(400).json({
        success: false,
        message: `PDF export supports up to ${PDF_MAX_ROWS.toLocaleString('en-IN')} rows (matched ${totalMatching.toLocaleString('en-IN')}). Narrow your filter or export as Excel or CSV.`
      });
    }

    // Compute segregated active (ISSUED) vs CANCELLED summary directly in MongoDB via exact Decimal128 (O(1) heap)
    const [[summaryFacet], admin] = await Promise.all([
      DebitNote.aggregate([
        { $match: query },
        {
          $facet: {
            issued: [
              { $match: { status: { $ne: 'CANCELLED' } } },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  taxable: { $sum: { $toDecimal: { $ifNull: ['$totals.totalTaxable', 0] } } },
                  gst: { $sum: { $toDecimal: { $ifNull: ['$totals.totalGST', 0] } } },
                  net: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } }
                }
              }
            ],
            cancelled: [
              { $match: { status: 'CANCELLED' } },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  net: { $sum: { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } } }
                }
              }
            ],
            suppliers: [
              { $group: { _id: '$supplierId' } },
              { $count: 'count' }
            ]
          }
        }
      ]),
      Admin.findById(tenantId).select('firmName').lean()
    ]);

    const firmName = admin?.firmName || 'Bharat Enterprise';
    const generatedBy =
      req.user?.name || req.user?.employeeName || req.user?.adminName || req.user?.username || 'User';

    const issuedRow = summaryFacet?.issued?.[0];
    const cancelledRow = summaryFacet?.cancelled?.[0];
    const issuedCount = Number(issuedRow?.count) || 0;
    const cancelledCount = Number(cancelledRow?.count) || 0;
    const uniqueSuppliersCount = Number(summaryFacet?.suppliers?.[0]?.count) || 0;

    const activeTaxableVal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(issuedRow?.taxable));
    const activeGstVal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(issuedRow?.gst));
    const activeNetVal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(issuedRow?.net));
    const cancelledNetVal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(cancelledRow?.net));

    const filterMeta: Record<string, string> = {};
    if (status && status !== 'all') filterMeta['Status'] = String(status);
    if (reasonCategory && reasonCategory !== 'all') filterMeta['Reason'] = String(reasonCategory);
    if (startDate) filterMeta['Start Date'] = String(startDate);
    if (endDate) filterMeta['End Date'] = String(endDate);
    if (search) filterMeta['Search'] = String(search).trim();
    if (supplierId) filterMeta['Supplier ID'] = String(supplierId);
    if (purchaseId) filterMeta['Purchase ID'] = String(purchaseId);

    const summaryItems = [
      { label: 'Total Records in Register', value: issuedCount + cancelledCount, format: 'integer' as const },
      { label: 'Active (Issued) Debit Notes', value: issuedCount, format: 'integer' as const },
      { label: 'Cancelled Debit Notes', value: cancelledCount, format: 'integer' as const },
      { label: 'Active Taxable Value (Issued)', value: activeTaxableVal, format: 'currency' as const },
      { label: 'Active GST Value (Issued)', value: activeGstVal, format: 'currency' as const },
      { label: 'Active Net Debit Value (Issued)', value: activeNetVal, format: 'currency' as const },
      { label: 'Cancelled Notes Value (Excluded)', value: cancelledNetVal, format: 'currency' as const },
      { label: 'Unique Suppliers', value: uniqueSuppliersCount, format: 'integer' as const }
    ];

    // ─── STREAMING EXCEL (ExcelJS.stream.xlsx.WorkbookWriter — ~15 MB RAM even at 50k rows!) ───
    if (format === 'excel') {
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);

      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: res,
        useStyles: true,
        useSharedStrings: false
      });

      const dataSheet = workbook.addWorksheet('Debit Notes Register');
      dataSheet.columns = columns.map((col) => ({
        header: col.header,
        key: String(col.key),
        width: col.width || 16
      }));

      // Style header row cleanly
      const headerRow = dataSheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      headerRow.commit();

      const cursor = DebitNote.aggregate([
        { $match: query },
        { $sort: { debitNoteDate: -1, _id: -1 } },
        EXPORT_PROJECT_STAGE
      ])
        .allowDiskUse(true)
        .cursor({ batchSize: 500 });

      let aborted = false;
      const onClose = () => {
        aborted = true;
        cursor.close().catch(() => {});
      };
      res.on('close', onClose);

      try {
        for await (const doc of cursor as any) {
          if (aborted) break;
          const row = mapProjectedDocToExportRow(doc);
          const excelRow: Record<string, any> = {};
          for (const col of columns) {
            let val: any = row[col.key as keyof DebitNoteExportRow];
            if (col.format === 'date' && val instanceof Date && !Number.isNaN(val.getTime())) {
              val = new Date(val.getTime() + IST_OFFSET_MS);
            } else if (typeof val === 'string') {
              val = sanitizeSpreadsheetText(val);
            }
            excelRow[String(col.key)] = val ?? '';
          }
          const added = dataSheet.addRow(excelRow);
          columns.forEach((col, idx) => {
            const cell = added.getCell(idx + 1);
            if (col.format === 'currency') cell.numFmt = '₹#,##0.00';
            else if (col.format === 'integer') cell.numFmt = '#,##0';
            else if (col.format === 'date') cell.numFmt = 'dd mmm yyyy';
          });
          added.commit();
        }
      } finally {
        res.off('close', onClose);
        await cursor.close().catch(() => {});
      }

      if (aborted) return;
      dataSheet.commit();

      // Dedicated Summary Sheet (segregated active vs cancelled totals)
      const summarySheet = workbook.addWorksheet('Summary');
      summarySheet.columns = [
        { header: 'Metric', key: 'label', width: 34 },
        { header: 'Value', key: 'value', width: 24 }
      ];
      summarySheet.addRow({ label: 'Report Title', value: 'Purchase Return Debit Notes Register (Commercial)' }).commit();
      summarySheet.addRow({ label: 'Firm Name', value: sanitizeSpreadsheetText(firmName) }).commit();
      summarySheet.addRow({ label: 'Generated By', value: sanitizeSpreadsheetText(generatedBy) }).commit();
      for (const [k, v] of Object.entries(filterMeta)) {
        summarySheet.addRow({ label: `Filter: ${k}`, value: sanitizeSpreadsheetText(v) }).commit();
      }
      summarySheet.addRow({ label: '', value: '' }).commit();
      for (const s of summaryItems) {
        const sr = summarySheet.addRow({ label: s.label, value: s.value });
        if (s.format === 'currency') sr.getCell(2).numFmt = '₹#,##0.00';
        if (s.format === 'integer') sr.getCell(2).numFmt = '#,##0';
        sr.commit();
      }
      summarySheet.commit();
      await workbook.commit();
      return;
    }

    // ─── PDF (Bounded to PDF_MAX_ROWS = 2,500 projected rows) ───
    const projectedDocs = await DebitNote.aggregate([
      { $match: query },
      { $sort: { debitNoteDate: -1, _id: -1 } },
      EXPORT_PROJECT_STAGE
    ]).allowDiskUse(true);

    const dataRows: DebitNoteExportRow[] = projectedDocs.map(mapProjectedDocToExportRow);

    const exportDefinition: ExportDefinition<DebitNoteExportRow> = {
      title: 'Purchase Return Debit Notes Register (Commercial)',
      filename,
      columns,
      dataRows,
      metadata: {
        firmName,
        generatedBy,
        generatedAt: new Date(),
        filters: filterMeta
      },
      summary: summaryItems
    };

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    return buildPDF(exportDefinition, res);
  } catch (error) {
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    next(error);
  }
};
