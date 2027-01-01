import type { Request, Response, NextFunction } from 'express';
import { once } from 'events';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { creditNoteService } from '../services/creditNoteService';
import { ExportColumn, ExportDefinition } from '../utils/export/types';
import { buildPDF } from '../utils/export/pdf';
import { formatValue, sanitizeFilename } from '../utils/export/helpers';
import {
  decimal128ToPaiseBigInt,
  fromAggregatePaiseBigInt,
  parseISTDateBoundary
} from '../utils/paiseMath';

const CreditNote = require('../models/CreditNote');
const Admin = require('../models/Admin');
const getTenantId = require('../utils/getTenantId');
const { numberToWords } = require('../utils/numberToWords');

const CSV_MAX_ROWS = Math.max(1000, parseInt(process.env.CREDIT_NOTE_EXPORT_CSV_MAX_ROWS || '250000', 10) || 250000);
const EXCEL_MAX_ROWS = Math.max(1000, parseInt(process.env.CREDIT_NOTE_EXPORT_EXCEL_MAX_ROWS || '50000', 10) || 50000);
const PDF_MAX_ROWS = Math.max(100, parseInt(process.env.CREDIT_NOTE_EXPORT_PDF_MAX_ROWS || '2500', 10) || 2500);

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const NUMERIC_FORMATS = new Set(['number', 'currency', 'integer']);
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

interface AuthenticatedRequest extends Request {
  user?: any;
  admin?: any;
}

interface CreditNoteExportRow {
  creditNoteNumber: string;
  creditNoteDate: Date | string;
  financialYear: string;
  invoiceNumber: string;
  customerName: string;
  customerGstin: string;
  itemCount: number;
  taxableAmount: number;
  gstAmount: number;
  netTotal: number;
  reasonCategory: string;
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

const formatDateIST = (dateVal: any): string => {
  if (!dateVal) return '-';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
};

const inrNumber = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const EXPORT_PROJECT_STAGE = {
  $project: {
    creditNoteNumber: 1,
    creditNoteDate: { $ifNull: ['$creditNoteDate', '$createdAt'] },
    financialYear: { $ifNull: ['$financialYear', '-'] },
    invoiceNumber: 1,
    'customer.customerName': 1,
    'customer.gstin': 1,
    itemCount: { $size: { $ifNull: ['$items', []] } },
    'totals.totalTaxable': 1,
    'totals.totalGST': 1,
    'totals.netTotal': 1,
    reasonCategory: { $ifNull: ['$reasonCategory', 'OTHER'] },
    status: { $ifNull: ['$status', 'ISSUED'] }
  }
};

const mapProjectedDocToExportRow = (cn: any): CreditNoteExportRow => ({
  creditNoteNumber: cn.creditNoteNumber || '',
  creditNoteDate: cn.creditNoteDate ? new Date(cn.creditNoteDate) : '',
  financialYear: cn.financialYear || '-',
  invoiceNumber: cn.invoiceNumber || '-',
  customerName: cn.customer?.customerName || 'Unknown Customer',
  customerGstin: cn.customer?.gstin || '-',
  itemCount: Number(cn.itemCount) || 0,
  taxableAmount: Number(cn.totals?.totalTaxable) || 0,
  gstAmount: Number(cn.totals?.totalGST) || 0,
  netTotal: Number(cn.totals?.netTotal) || 0,
  reasonCategory: cn.reasonCategory || 'OTHER',
  status: cn.status || 'ISSUED'
});

/**
 * Streaming Credit Notes Register Export (CSV, Excel, PDF)
 * Preserves CANCELLED vouchers in audit register while excluding cancelled amounts from active KPI totals.
 */
export const exportCreditNotes = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const tenantId = getTenantId(req);
    const format = String(req.query.format || 'excel').toLowerCase();
    const { startDate, endDate, status, customerId, invoiceId, reasonCategory, search } = req.query;

    if (!['csv', 'excel', 'pdf'].includes(format)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid export format. Supported: excel, csv, pdf'
      });
    }

    const match = creditNoteService.buildListFilterMatch(tenantId, {
      startDate,
      endDate,
      status,
      customerId,
      invoiceId,
      reasonCategory,
      search
    });

    const [summaryRow] = await CreditNote.aggregate([
      { $match: match },
      {
        $addFields: {
          isCancelled: { $eq: ['$status', 'CANCELLED'] }
        }
      },
      {
        $group: {
          _id: null,
          totalRows: { $sum: 1 },
          issuedCount: { $sum: { $cond: ['$isCancelled', 0, 1] } },
          cancelledCount: { $sum: { $cond: ['$isCancelled', 1, 0] } },
          activeTaxableDecimal: {
            $sum: {
              $cond: ['$isCancelled', { $toDecimal: 0 }, { $toDecimal: { $ifNull: ['$totals.totalTaxable', 0] } }]
            }
          },
          activeGstDecimal: {
            $sum: {
              $cond: ['$isCancelled', { $toDecimal: 0 }, { $toDecimal: { $ifNull: ['$totals.totalGST', 0] } }]
            }
          },
          activeNetDecimal: {
            $sum: {
              $cond: ['$isCancelled', { $toDecimal: 0 }, { $toDecimal: { $ifNull: ['$totals.netTotal', 0] } }]
            }
          }
        }
      }
    ]);

    const totalCount = summaryRow?.totalRows || 0;
    if (totalCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'No credit notes found matching the selected filters'
      });
    }

    const formatCap = format === 'csv' ? CSV_MAX_ROWS : format === 'excel' ? EXCEL_MAX_ROWS : PDF_MAX_ROWS;
    if (totalCount > formatCap) {
      return res.status(400).json({
        success: false,
        message: `Export exceeds maximum ${format.toUpperCase()} limit (${formatCap.toLocaleString('en-IN')} rows; matched ${totalCount.toLocaleString('en-IN')}). Narrow the date range or export as CSV.`
      });
    }

    const columns: ExportColumn<CreditNoteExportRow>[] = [
      { key: 'creditNoteNumber', header: 'Credit Note #', width: 18, align: 'left' },
      { key: 'creditNoteDate', header: 'Date', width: 12, align: 'center', format: 'date' },
      { key: 'financialYear', header: 'FY', width: 9, align: 'center' },
      { key: 'invoiceNumber', header: 'Orig. Invoice #', width: 16, align: 'left' },
      { key: 'customerName', header: 'Customer Name', width: 22, align: 'left' },
      { key: 'customerGstin', header: 'Customer GSTIN', width: 17, align: 'center' },
      { key: 'itemCount', header: 'Lines', width: 7, align: 'center', format: 'integer' },
      { key: 'taxableAmount', header: 'Taxable Amt', width: 14, align: 'right', format: 'currency' },
      { key: 'gstAmount', header: 'GST Amt', width: 12, align: 'right', format: 'currency' },
      { key: 'netTotal', header: 'Net Credit', width: 14, align: 'right', format: 'currency' },
      { key: 'reasonCategory', header: 'Reason', width: 14, align: 'center' },
      { key: 'status', header: 'Status', width: 11, align: 'center' }
    ];

    const dateLabel = new Date(Date.now() + IST_OFFSET_MS).toISOString().split('T')[0];
    const baseFilename = sanitizeFilename(`credit_notes_register_${dateLabel}`);

    const activeIssuedCount = summaryRow?.issuedCount || 0;
    const cancelledCount = summaryRow?.cancelledCount || 0;
    const activeTaxableTotal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(summaryRow?.activeTaxableDecimal));
    const activeGstTotal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(summaryRow?.activeGstDecimal));
    const activeNetTotal = fromAggregatePaiseBigInt(decimal128ToPaiseBigInt(summaryRow?.activeNetDecimal));

    const cursorPipeline = [
      { $match: match },
      { $sort: { creditNoteDate: -1 as const, _id: -1 as const } },
      EXPORT_PROJECT_STAGE
    ];

    // 1. Streaming CSV (with drain backpressure & disconnect abort)
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseFilename}.csv"`);
      res.write('\uFEFF');
      res.write(columns.map((c) => escapeCsvCell(c.header, false)).join(',') + '\r\n');

      let aborted = false;
      const cursor = CreditNote.aggregate(cursorPipeline).allowDiskUse(true).cursor({ batchSize: 500 });
      res.on('close', () => {
        aborted = true;
        cursor.close().catch(() => {});
      });

      try {
        for await (const doc of cursor) {
          if (aborted) break;
          const row = mapProjectedDocToExportRow(doc);
          const line = columns
            .map((col) => {
              const raw = (row as any)[col.key];
              const isNum = NUMERIC_FORMATS.has(col.format || '');
              const formatted = formatValue(raw, col.format);
              return escapeCsvCell(formatted, isNum);
            })
            .join(',');
          if (!res.write(line + '\r\n')) {
            await once(res, 'drain');
          }
        }
      } finally {
        await cursor.close().catch(() => {});
      }
      if (!aborted) res.end();
      return;
    }

    // 2. Streaming Excel (with disconnect abort & allowDiskUse)
    if (format === 'excel') {
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${baseFilename}.xlsx"`);

      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: res,
        useStyles: true,
        useSharedStrings: false
      });
      const sheet = workbook.addWorksheet('Credit Notes Register');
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
        fgColor: { argb: 'FF0F766E' }
      };
      headerRow.commit();

      let aborted = false;
      const cursor = CreditNote.aggregate(cursorPipeline).allowDiskUse(true).cursor({ batchSize: 500 });
      res.on('close', () => {
        aborted = true;
        cursor.close().catch(() => {});
      });

      try {
        for await (const doc of cursor) {
          if (aborted) break;
          const row = mapProjectedDocToExportRow(doc);
          const excelRow: Record<string, any> = {};
          for (const col of columns) {
            const val = (row as any)[col.key];
            if (col.format === 'date' && val instanceof Date) {
              excelRow[col.key] = formatDateIST(val);
            } else if (NUMERIC_FORMATS.has(col.format || '')) {
              excelRow[col.key] = Number(val) || 0;
            } else {
              excelRow[col.key] = sanitizeSpreadsheetText(val);
            }
          }
          sheet.addRow(excelRow).commit();
        }
      } finally {
        await cursor.close().catch(() => {});
      }

      if (!aborted) {
        sheet.commit();
        await workbook.commit();
      }
      return;
    }

    // 3. Paginated PDF Register
    const admin = await Admin.findById(tenantId).select('firmName firmAddress firmGSTIN firmPhone').lean();
    const docs = await CreditNote.aggregate(cursorPipeline).allowDiskUse(true);
    const dataRows = docs.map(mapProjectedDocToExportRow);

    const startLabel = startDate ? formatDateIST(parseISTDateBoundary(String(startDate), false)) : 'All Time';
    const endLabel = endDate ? formatDateIST(parseISTDateBoundary(String(endDate), true)) : 'Today';
    const generatedBy = req.user?.name || req.user?.email || admin?.firmName || 'Admin';

    const def: ExportDefinition<CreditNoteExportRow> = {
      title: 'Sales Return Credit Notes Register (GST Sec. 34(1))',
      filename: baseFilename,
      columns,
      dataRows,
      metadata: {
        firmName: admin?.firmName || 'Bharat Enterprise',
        generatedBy,
        generatedAt: new Date(),
        filters: {
          Period: `${startLabel} to ${endLabel}`,
          Status: status ? String(status) : 'All (Active + Cancelled Audit)'
        }
      },
      summary: [
        { label: 'Active Credit Notes', value: activeIssuedCount, format: 'integer' },
        { label: 'Cancelled (Audit)', value: cancelledCount, format: 'integer' },
        { label: 'Active Taxable Credited', value: activeTaxableTotal, format: 'currency' },
        { label: 'Active GST Credited', value: activeGstTotal, format: 'currency' },
        { label: 'Active Net Credit', value: activeNetTotal, format: 'currency' }
      ]
    };

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseFilename}.pdf"`);
    return buildPDF(def, res);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    next(error);
  }
};

/**
 * Single Credit Note Statutory PDF (CGST Act Section 34(1) / Rule 53(1A))
 * GET /api/credit-notes/:id/pdf
 */
export const generateSingleCreditNotePDF = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const tenantId = getTenantId(req);
    const cnId = Array.isArray(req.params.id) ? req.params.id[0] : String(req.params.id || '');
    const cn = await creditNoteService.getCreditNoteById(tenantId, cnId);
    const admin = await Admin.findById(tenantId).select('firmName firmAddress firmPhone phone firmGSTIN firmDL').lean();

    // Preserve historical immutable distributor snapshot on statutory GST Credit Note first
    const firmName = cn.distributor?.firmName || admin?.firmName || 'BHARAT ENTERPRISE';
    const firmAddress = cn.distributor?.firmAddress || admin?.firmAddress || '';
    const firmPhone = cn.distributor?.firmPhone || admin?.firmPhone || admin?.phone || '';
    const firmGSTIN = cn.distributor?.firmGSTIN || admin?.firmGSTIN || '';
    const firmDL = cn.distributor?.firmDL || admin?.firmDL || '';
    const isIGST = Boolean(cn.isIGST || (Number(cn.totals?.totalIGST) || 0) > 0);
    const isCancelled = cn.status === 'CANCELLED';

    const doc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 32, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const endPromise = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const pageLeft = 32;
    const contentWidth = doc.page.width - 64;

    // Header banner
    doc.rect(pageLeft, 32, contentWidth, 56).fillAndStroke('#f8fafc', '#cbd5e1');
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f172a').text(firmName.toUpperCase(), pageLeft + 10, 40, { width: contentWidth * 0.62 });
    if (firmAddress) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(firmAddress, pageLeft + 10, 58, { width: contentWidth * 0.62 });
    }
    const metaRight = [
      firmGSTIN ? `GSTIN: ${firmGSTIN}` : '',
      firmDL ? `DL No: ${firmDL}` : '',
      firmPhone ? `Ph: ${firmPhone}` : ''
    ].filter(Boolean).join('  |  ');
    if (metaRight) {
      doc.font('Helvetica').fontSize(7).fillColor('#334155').text(metaRight, pageLeft + 10, 74, { width: contentWidth * 0.62 });
    }

    // Document title badge on right
    doc.rect(pageLeft + contentWidth - 170, 38, 160, 42).fill(isCancelled ? '#991b1b' : '#b45309');
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#ffffff').text(
      isCancelled ? 'CANCELLED CREDIT NOTE' : 'CREDIT NOTE',
      pageLeft + contentWidth - 166,
      46,
      { width: 152, align: 'center' }
    );
    doc.font('Helvetica').fontSize(7).fillColor('#fef3c7').text(
      'GST Section 34(1) Sales Return',
      pageLeft + contentWidth - 166,
      64,
      { width: 152, align: 'center' }
    );

    // Party & Voucher Info box
    const infoY = 96;
    doc.rect(pageLeft, infoY, contentWidth, 64).stroke('#cbd5e1');
    const midX = pageLeft + contentWidth * 0.54;
    doc.moveTo(midX, infoY).lineTo(midX, infoY + 64).stroke('#cbd5e1');

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b').text('CREDIT ISSUED TO', pageLeft + 8, infoY + 6);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a').text(`M/s ${cn.customer?.customerName || 'Customer'}`, pageLeft + 8, infoY + 18, { width: midX - pageLeft - 14 });
    if (cn.customer?.address) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(cn.customer.address, pageLeft + 8, infoY + 31, { width: midX - pageLeft - 14, height: 18, ellipsis: true });
    }
    const custMeta = [
      cn.customer?.phone ? `Ph: ${cn.customer.phone}` : '',
      cn.customer?.gstin ? `GSTIN: ${cn.customer.gstin}` : '',
      cn.customer?.dlNo ? `DL: ${cn.customer.dlNo}` : ''
    ].filter(Boolean).join('  |  ');
    if (custMeta) {
      doc.font('Helvetica').fontSize(7).fillColor('#475569').text(custMeta, pageLeft + 8, infoY + 50, { width: midX - pageLeft - 14 });
    }

    const voucherLines = [
      ['Credit Note No:', cn.creditNoteNumber || '-'],
      ['Voucher Date:', formatDateIST(cn.creditNoteDate || cn.createdAt)],
      ['Original Invoice:', `${cn.invoiceNumber || '-'}${cn.invoiceDate ? ` (${formatDateIST(cn.invoiceDate)})` : ''}`],
      ['Status / Reason:', `${cn.status || 'ISSUED'} · ${cn.reasonCategory || 'OTHER'}`]
    ];
    let vy = infoY + 8;
    for (const [k, v] of voucherLines) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#475569').text(k, midX + 8, vy, { width: 82 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(v, midX + 92, vy, { width: contentWidth - (midX - pageLeft) - 98 });
      vy += 13;
    }

    // Items Table
    const cols = [
      { label: '#', w: 22, align: 'center' as const },
      { label: 'Product / HSN / Batch', w: 170, align: 'left' as const },
      { label: 'Qty', w: 34, align: 'center' as const },
      { label: 'Free', w: 28, align: 'center' as const },
      { label: 'Rate', w: 54, align: 'right' as const },
      { label: 'Disc%', w: 34, align: 'center' as const },
      { label: 'Taxable', w: 62, align: 'right' as const },
      { label: 'GST', w: 58, align: 'right' as const },
      { label: 'Total', w: contentWidth - (22 + 170 + 34 + 28 + 54 + 34 + 62 + 58), align: 'right' as const }
    ];

    let curY = infoY + 74;
    const drawTableHeader = () => {
      doc.rect(pageLeft, curY, contentWidth, 20).fill('#0f172a');
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
      let x = pageLeft;
      for (const c of cols) {
        doc.text(c.label, x + 3, curY + 6, { width: c.w - 6, align: c.align });
        x += c.w;
      }
      curY += 20;
    };

    drawTableHeader();

    const items = cn.items || [];
    items.forEach((it: any, idx: number) => {
      if (curY + 24 > doc.page.height - 150) {
        doc.addPage();
        curY = 36;
        drawTableHeader();
      }
      if (idx % 2 === 0) {
        doc.rect(pageLeft, curY, contentWidth, 22).fill('#f8fafc');
      }
      const metaSub = [
        it.hsnCode ? `HSN:${it.hsnCode}` : '',
        it.batchNo && it.batchNo !== 'UNNAMED' ? `B:${it.batchNo}` : ''
      ].filter(Boolean).join(' · ');

      const rowVals = [
        String(idx + 1),
        metaSub ? `${it.productName}\n${metaSub}` : String(it.productName || '-'),
        String(Number(it.quantityReturned) || 0),
        String(Number(it.freeQuantityReturned) || 0),
        inrNumber.format(Number(it.rate) || 0),
        `${Number(it.schemeDiscount) || 0}%`,
        inrNumber.format(Number(it.taxableAmount) || 0),
        `${inrNumber.format(Number(it.gstAmount) || 0)} (${Number(it.gstPercent) || 0}%)`,
        inrNumber.format(Number(it.totalAmount) || 0)
      ];

      let x = pageLeft;
      cols.forEach((c, ci) => {
        doc.font(ci === 1 || ci === 8 ? 'Helvetica-Bold' : 'Helvetica').fontSize(ci === 1 && metaSub ? 6.8 : 7.5).fillColor('#0f172a');
        doc.text(rowVals[ci], x + 3, curY + (ci === 1 && metaSub ? 3 : 7), { width: c.w - 6, align: c.align });
        x += c.w;
      });
      doc.moveTo(pageLeft, curY + 22).lineTo(pageLeft + contentWidth, curY + 22).stroke('#e2e8f0');
      curY += 22;
    });

    // Totals & Words Summary
    if (curY + 135 > doc.page.height - 36) {
      doc.addPage();
      curY = 36;
    }
    curY += 10;

    const totalDiscount = Number(cn.totals?.totalDiscount) || 0;
    const totalTaxable = Number(cn.totals?.totalTaxable) || 0;
    const baseAmount = Number(cn.totals?.baseAmount) > 0
      ? Number(cn.totals.baseAmount)
      : Math.round((totalTaxable + totalDiscount) * 100) / 100;
    const roundOff = Number(cn.totals?.roundOff) || 0;
    const netTotal = Number(cn.totals?.netTotal) || 0;
    const words = (cn.totals?.amountInWords || numberToWords(netTotal)).toUpperCase();

    const leftW = contentWidth * 0.54;
    const rightX = pageLeft + leftW + 12;
    const rightW = contentWidth - leftW - 12;

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#475569').text('AMOUNT IN WORDS:', pageLeft, curY);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(words, pageLeft, curY + 11, { width: leftW });

    if (cn.reason) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#475569').text('RETURN REASON:', pageLeft, curY + 38);
      doc.font('Helvetica').fontSize(7.5).fillColor('#1e293b').text(cn.reason, pageLeft, curY + 49, { width: leftW });
    }
    if (isCancelled && cn.cancelReason) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#991b1b').text(`CANCELLED REASON: ${cn.cancelReason}`, pageLeft, curY + 74, { width: leftW });
    }

    const totRows: Array<[string, string, boolean?]> = [];
    if (totalDiscount > 0) {
      totRows.push(['Subtotal', `Rs. ${inrNumber.format(baseAmount)}`]);
      totRows.push(['Discount', `-Rs. ${inrNumber.format(totalDiscount)}`]);
    }
    totRows.push(['Taxable Amount', `Rs. ${inrNumber.format(totalTaxable)}`]);
    if (isIGST) {
      totRows.push(['IGST', `Rs. ${inrNumber.format(Number(cn.totals?.totalIGST ?? cn.totals?.totalGST) || 0)}`]);
    } else {
      totRows.push(['CGST', `Rs. ${inrNumber.format(Number(cn.totals?.totalCGST) || 0)}`]);
      totRows.push(['SGST', `Rs. ${inrNumber.format(Number(cn.totals?.totalSGST) || 0)}`]);
    }
    if (roundOff !== 0) {
      totRows.push(['Round Off', roundOff >= 0 ? `+Rs. ${inrNumber.format(roundOff)}` : `-Rs. ${inrNumber.format(Math.abs(roundOff))}`]);
    }
    totRows.push(['NET CREDIT', `Rs. ${inrNumber.format(netTotal)}`, true]);

    let ty = curY;
    for (const [label, val, isBold] of totRows) {
      if (isBold) {
        doc.rect(rightX, ty - 2, rightW, 20).fillAndStroke('#fffbeb', '#d97706');
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#92400e');
        doc.text(label, rightX + 6, ty + 3, { width: rightW * 0.5 });
        doc.text(val, rightX + rightW * 0.48, ty + 3, { width: rightW * 0.5 - 6, align: 'right' });
        ty += 22;
      } else {
        doc.font('Helvetica').fontSize(8).fillColor('#1e293b');
        doc.text(label, rightX + 4, ty, { width: rightW * 0.5 });
        doc.text(val, rightX + rightW * 0.48, ty, { width: rightW * 0.5 - 4, align: 'right' });
        ty += 14;
      }
    }

    const sigY = Math.max(curY + 95, ty + 20);
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text('Customer Acknowledgement', pageLeft, sigY + 18, { width: 150 });
    doc.moveTo(pageLeft, sigY + 15).lineTo(pageLeft + 140, sigY + 15).stroke('#94a3b8');

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(`For ${firmName}`, rightX, sigY - 8, { width: rightW, align: 'right' });
    doc.moveTo(rightX + rightW - 140, sigY + 15).lineTo(rightX + rightW, sigY + 15).stroke('#94a3b8');
    doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text('Authorized Signatory', rightX, sigY + 18, { width: rightW, align: 'right' });

    doc.end();
    const pdfBuf = await endPromise;
    const filename = sanitizeFilename(`CreditNote_${cn.creditNoteNumber || cn._id}.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdfBuf);
  } catch (error: any) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
};
