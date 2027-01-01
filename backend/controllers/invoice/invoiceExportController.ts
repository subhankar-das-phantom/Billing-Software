import type { NextFunction, Response } from 'express';
import type PDFKit from 'pdfkit';
import type { AuthenticatedRequest, IDistributorSnapshot, IInvoice } from './types';

const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');
const Invoice = require('../../models/Invoice');
const Admin = require('../../models/Admin');
const { generateInvoiceExcel, generateInvoiceCSV } = require('../../utils/excelExport');
const { numberToWords } = require('../../utils/numberToWords');
const getTenantId = require('../../utils/getTenantId');

type QueryValue = unknown;
type InvoiceQuery = {
  tenantId: unknown;
  _id?: { $in: string[] };
  invoiceDate?: {
    $gte?: Date;
    $lte?: Date;
  };
};

const currency = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const formatCurrency = (value?: number) => `Rs. ${currency.format(Number(value) || 0)}`;

const formatDate = (dateValue?: Date | string) => {
  const date = new Date(dateValue || '');
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
};

const formatDateTime = (dateValue: Date = new Date()) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(dateValue);

const parseISTDateBoundary = (dateInput: QueryValue, endOfDay = false) => {
  const raw = singleQueryValue(dateInput);
  if (!raw) return null;

  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    const timePart = endOfDay ? '23:59:59.999' : '00:00:00.000';
    const parsed = new Date(`${year}-${month}-${day}T${timePart}+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

function singleQueryValue(value: QueryValue) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  if (rawValue === undefined || rawValue === null) return '';
  return String(rawValue);
}

const MAX_EXPORT_RECORDS = 5000;
const MAX_EXPORT_DAYS_MS = 366 * 24 * 60 * 60 * 1000;

function buildInvoiceQuery(req: AuthenticatedRequest): InvoiceQuery | { error: string } {
  const { invoices: invoiceIds, startDate, endDate } = req.query as Record<string, QueryValue>;
  const tenantId = getTenantId(req);
  const query: InvoiceQuery = { tenantId };

  const idsValue = singleQueryValue(invoiceIds);
  if (idsValue) {
    const ids = idsValue.split(',').map((id) => id.trim()).filter(Boolean);
    if (!ids.length || ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return { error: 'Invalid invoice IDs for export' };
    }
    query._id = { $in: ids };
    return query;
  }

  const hasStartDate = Boolean(singleQueryValue(startDate));
  const hasEndDate = Boolean(singleQueryValue(endDate));

  if (hasStartDate || hasEndDate) {
    const invoiceDate: InvoiceQuery['invoiceDate'] = {};

    if (hasStartDate) {
      const start = parseISTDateBoundary(startDate, false);
      if (!start) return { error: 'Invalid start date for export' };
      invoiceDate.$gte = start;
    }

    if (hasEndDate) {
      const end = parseISTDateBoundary(endDate, true);
      if (!end) return { error: 'Invalid end date for export' };
      invoiceDate.$lte = end;
    }

    if (invoiceDate.$gte && invoiceDate.$lte) {
      if (invoiceDate.$gte > invoiceDate.$lte) {
        return { error: 'startDate must be before or equal to endDate' };
      }
      if ((invoiceDate.$lte.getTime() - invoiceDate.$gte.getTime()) > MAX_EXPORT_DAYS_MS) {
        return { error: 'Export date range cannot exceed 365 days' };
      }
    }

    query.invoiceDate = invoiceDate;
  }

  return query;
}

function safeText(value: unknown, fallback = 'N/A') {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  return text || fallback;
}

function measureTextHeight(
  doc: PDFKit.PDFDocument,
  text: string,
  font: string,
  fontSize: number,
  width: number,
  options: PDFKit.Mixins.TextOptions = {}
): number {
  if (!text) return 0;
  doc.font(font).fontSize(fontSize);
  return doc.heightOfString(text, { width, ...options });
}

function formatAmountInWords(invoice: IInvoice) {
  const existing = safeText(invoice.totals?.amountInWords, '');
  if (existing) return existing;
  return numberToWords(Number(invoice.totals?.netTotal) || 0);
}

function drawCell(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  options: PDFKit.Mixins.TextOptions = {}
) {
  doc.rect(x, y, width, height).stroke('#cbd5e1');
  const padX = width < 30 ? 2 : 3;
  doc.text(text, x + padX, y + 5, {
    width: width - (padX * 2),
    height: height - 6,
    ellipsis: true,
    ...options
  });
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number, header?: () => void) {
  if (doc.y + neededHeight <= doc.page.height - doc.page.margins.bottom) return;
  doc.addPage();
  if (header) header();
}

function formatDateRange(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return 'All Time';
  const start = startDate ? formatDate(startDate) : '';
  const end = endDate ? formatDate(endDate) : '';
  if (start && end) {
    return start === end ? start : `${start} — ${end}`;
  }
  if (start) return `From ${start}`;
  return `Up to ${end}`;
}

function drawReportHeader(doc: PDFKit.PDFDocument, title: string, subtitle?: string) {
  doc
    .font('Helvetica-Bold')
    .fontSize(18)
    .fillColor('#0f172a')
    .text(title, { align: 'center' });

  if (subtitle) {
    doc
      .moveDown(0.3)
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(subtitle, { align: 'center' });
  }

  doc.moveDown(1);
}

interface BulkExportOptions {
  firmName?: string;
  dateRange?: string;
}

function drawBulkInvoicePDF(doc: PDFKit.PDFDocument, invoices: IInvoice[], options: BulkExportOptions = {}) {
  // Firm name banner
  if (options.firmName) {
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#0f172a')
      .text(options.firmName, { align: 'center' });
    doc.moveDown(0.3);
  }

  const subtitleParts = [];
  if (options.dateRange) subtitleParts.push(`Period: ${options.dateRange}`);
  subtitleParts.push(`Generated on ${formatDateTime()}`);

  drawReportHeader(doc, 'Invoice Export Report', subtitleParts.join('  |  '));

  // Exclude cancelled invoices from financial summary
  const activeInvoices = invoices.filter((inv) => inv.status !== 'Cancelled');
  const cancelledCount = invoices.length - activeInvoices.length;
  const totalAmount = activeInvoices.reduce((sum, invoice) => sum + (invoice.totals?.netTotal || 0), 0);
  const totalTaxable = activeInvoices.reduce((sum, invoice) => sum + (invoice.totals?.totalTaxable || 0), 0);
  const totalGST = activeInvoices.reduce((sum, invoice) => sum + (invoice.totals?.totalGST || 0), 0);

  doc
    .roundedRect(doc.page.margins.left, doc.y, doc.page.width - doc.page.margins.left - doc.page.margins.right, 62, 6)
    .fillAndStroke('#f8fafc', '#cbd5e1');

  const summaryY = doc.y + 12;
  const summaryWidth = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / 4;
  const invoiceCountLabel = cancelledCount > 0
    ? `${invoices.length} (${activeInvoices.length} active)`
    : String(invoices.length);
  const summary = [
    ['Invoices', invoiceCountLabel],
    ['Taxable', formatCurrency(totalTaxable)],
    ['GST', formatCurrency(totalGST)],
    ['Net Total', formatCurrency(totalAmount)]
  ];

  summary.forEach(([label, value], index) => {
    const x = doc.page.margins.left + index * summaryWidth;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text(label, x + 10, summaryY, { width: summaryWidth - 20, align: 'center' })
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#0f172a')
      .text(value, x + 10, summaryY + 18, { width: summaryWidth - 20, align: 'center' });
  });

  doc.y = summaryY + 58;

  const columns = [
    { label: 'Invoice #', width: 88, align: 'left' as const },
    { label: 'Date', width: 72, align: 'left' as const },
    { label: 'Customer', width: 170, align: 'left' as const },
    { label: 'Items', width: 45, align: 'right' as const },
    { label: 'Status', width: 70, align: 'left' as const },
    { label: 'Net Total', width: 88, align: 'right' as const }
  ];

  const tableWidth = columns.reduce((sum, col) => sum + col.width, 0);
  const startX = doc.page.margins.left;
  const drawHeader = () => {
    let x = startX;
    const y = doc.y;
    doc.rect(startX, y, tableWidth, 22).fill('#0f766e');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
    columns.forEach((col) => {
      doc.text(col.label, x + 4, y + 7, { width: col.width - 8, align: col.align });
      x += col.width;
    });
    doc.y = y + 22;
  };

  drawHeader();
  invoices.forEach((invoice, index) => {
    const isCancelled = invoice.status === 'Cancelled';
    ensureSpace(doc, 24, drawHeader);
    const y = doc.y;

    // Cancelled rows: light red background; otherwise alternate
    if (isCancelled) {
      doc.rect(startX, y, tableWidth, 24).fill('#fef2f2');
    } else if (index % 2 === 0) {
      doc.rect(startX, y, tableWidth, 24).fill('#f8fafc');
    }

    // Cancelled rows use red text
    doc.font('Helvetica').fontSize(8).fillColor(isCancelled ? '#dc2626' : '#0f172a');
    let x = startX;
    const row = [
      safeText(invoice.invoiceNumber),
      formatDate(invoice.invoiceDate),
      safeText(invoice.customer?.customerName),
      String(invoice.items?.length || 0),
      safeText(invoice.status, 'Created'),
      formatCurrency(invoice.totals?.netTotal)
    ];

    columns.forEach((col, colIndex) => {
      drawCell(doc, row[colIndex], x, y, col.width, 24, { align: col.align });
      x += col.width;
    });
    doc.y = y + 24;
  });
}

function formatExpiryDate(rawDate?: string | Date | null) {
  if (!rawDate) return '-';
  if (typeof rawDate === 'string' && /^\d{2}\/\d{2}$/.test(rawDate.trim())) {
    return rawDate.trim();
  }
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return String(rawDate);
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: '2-digit',
    year: '2-digit'
  }).formatToParts(d);
  const month = parts.find(p => p.type === 'month')?.value || '';
  const year = parts.find(p => p.type === 'year')?.value || '';
  return month && year ? `${month}/${year}` : '-';
}

function drawSingleInvoicePDF(doc: PDFKit.PDFDocument, invoice: IInvoice, distributor: IDistributorSnapshot) {
  const pageLeft = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const isCancelled = invoice.status === 'Cancelled';

  // 1. TOP HEADER BRANDING CARD (Full contentWidth, dynamically sized before background fill)
  const headerCardY = doc.page.margins.top;
  const distX = pageLeft + 12;
  const distWidth = Math.floor((contentWidth - 36) * 0.6);
  const rightX = distX + distWidth + 12;
  const rightWidth = contentWidth - distWidth - 36;

  const firmNameText = safeText(distributor.firmName, '');
  const firmAddrText = safeText(distributor.firmAddress, 'Trading & Distribution');
  const distMetaParts: string[] = [];
  if (distributor.firmPhone) distMetaParts.push(`Phone: ${distributor.firmPhone}`);
  if (distributor.firmDL) distMetaParts.push(`DL No: ${distributor.firmDL}`);
  if (distributor.firmGSTIN) distMetaParts.push(`GSTIN: ${distributor.firmGSTIN}`);
  const distMetaText = distMetaParts.length > 0 ? distMetaParts.join('   |   ') : 'Authorized Wholesale & Distribution';

  const firmNameH = firmNameText ? measureTextHeight(doc, firmNameText, 'Helvetica-Bold', 15, distWidth) : 16;
  const firmAddrH = measureTextHeight(doc, firmAddrText, 'Helvetica', 7.5, distWidth);
  const distMetaH = measureTextHeight(doc, distMetaText, 'Helvetica', 7.5, distWidth);
  const leftHeaderY1 = headerCardY + 8;
  const leftHeaderY2 = leftHeaderY1 + firmNameH + 3;
  const leftHeaderY3 = leftHeaderY2 + firmAddrH + 3;
  const leftHeaderH = (leftHeaderY3 + distMetaH + 8) - headerCardY;

  const taxTitleH = measureTextHeight(doc, 'TAX INVOICE', 'Helvetica-Bold', 13, rightWidth, { align: 'right' });
  const rightTitleY = headerCardY + 8;
  let rightSubY = rightTitleY + taxTitleH + 4;
  let rightBodyY = rightSubY;
  let payLinesText = '';
  let rightHeaderH = 0;

  if (distributor.paymentInformation?.enabled) {
    const pay = distributor.paymentInformation;
    const payLines: string[] = [];
    if (pay.upiId) payLines.push(`UPI: ${pay.upiId}`);
    if (pay.accountNumber) payLines.push(`A/C: ${pay.accountNumber}`);
    if (pay.ifscCode) payLines.push(`IFSC: ${pay.ifscCode}`);
    payLinesText = payLines.join('  |  ');

    const payTitleH = measureTextHeight(doc, 'Bank & Payment Information', 'Helvetica-Bold', 7, rightWidth, { align: 'right' });
    rightBodyY = rightSubY + payTitleH + 3;
    const payTextH = payLinesText
      ? measureTextHeight(doc, payLinesText, 'Helvetica', 7, rightWidth, { align: 'right' })
      : 0;
    rightHeaderH = (rightBodyY + payTextH + 8) - headerCardY;
  } else {
    rightSubY = rightTitleY + taxTitleH + 5;
    const copyH = measureTextHeight(doc, 'Original for Recipient / Customer Copy', 'Helvetica', 7.5, rightWidth, { align: 'right' });
    rightHeaderH = (rightSubY + copyH + 8) - headerCardY;
  }

  const headerCardHeight = Math.max(60, Math.ceil(leftHeaderH), Math.ceil(rightHeaderH));

  doc.roundedRect(pageLeft, headerCardY, contentWidth, headerCardHeight, 4)
     .fillAndStroke('#f8fafc', '#cbd5e1');

  doc
    .font('Helvetica-Bold')
    .fontSize(15)
    .fillColor('#0f172a')
    .text(firmNameText, distX, leftHeaderY1, { width: distWidth });

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#475569')
    .text(firmAddrText, distX, leftHeaderY2, { width: distWidth });

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#334155')
    .text(distMetaText, distX, leftHeaderY3, { width: distWidth });

  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#0f766e')
    .text('TAX INVOICE', rightX, rightTitleY, { width: rightWidth, align: 'right' });

  if (distributor.paymentInformation?.enabled) {
    doc
      .font('Helvetica-Bold')
      .fontSize(7)
      .fillColor('#0f766e')
      .text('Bank & Payment Information', rightX, rightSubY, { width: rightWidth, align: 'right' });

    if (payLinesText) {
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#475569')
        .text(payLinesText, rightX, rightBodyY, { width: rightWidth, align: 'right' });
    }
  } else {
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#64748b')
      .text('Original for Recipient / Customer Copy', rightX, rightSubY, {
        width: rightWidth,
        align: 'right'
      });
  }

  let currentY = headerCardY + headerCardHeight + 6;

  // CANCELLED BANNER
  if (isCancelled) {
    doc.roundedRect(pageLeft, currentY, contentWidth, 20, 3)
       .fillAndStroke('#fef2f2', '#dc2626');
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#dc2626')
      .text('CANCELLED — This invoice has been cancelled and is excluded from accounts', pageLeft + 10, currentY + 5, {
        width: contentWidth - 20,
        align: 'center'
      });
    currentY += 24;
  }

  // 2. DUAL BALANCED PARTY CARDS (Measured before background fill so multi-line addresses never overlap)
  const partyGap = 8;
  const leftCardWidth = Math.floor(contentWidth * 0.54);
  const rightCardWidth = contentWidth - leftCardWidth - partyGap;
  const rightCardX = pageLeft + leftCardWidth + partyGap;
  const leftInnerW = leftCardWidth - 20;

  const custName = safeText(invoice.customer?.customerName || (invoice.customer as any)?.name, 'Cash Customer');
  const custNameLine = `M/s ${custName}`;
  const custAddress = safeText(invoice.customer?.address, '');
  const custMeta: string[] = [];
  if (invoice.customer?.phone) custMeta.push(`Ph: ${invoice.customer.phone}`);
  if (invoice.customer?.gstin) custMeta.push(`GSTIN: ${invoice.customer.gstin}`);
  if (invoice.customer?.dlNo) custMeta.push(`DL: ${invoice.customer.dlNo}`);
  const custMetaLine = custMeta.length > 0 ? custMeta.join('   |   ') : '-';

  const custNameH = measureTextHeight(doc, custNameLine, 'Helvetica-Bold', 8.5, leftInnerW);
  const custAddrH = custAddress
    ? measureTextHeight(doc, custAddress, 'Helvetica', 7, leftInnerW, { lineGap: 1.5 })
    : 0;
  const custMetaH = measureTextHeight(doc, custMetaLine, 'Helvetica', 7, leftInnerW);

  const custNameY = currentY + 19;
  const custAddrY = custNameY + custNameH + 3;
  const custMetaY = custAddress ? (custAddrY + custAddrH + 4) : (custNameY + custNameH + 4);
  const leftPartyH = (custMetaY + custMetaH + 7) - currentY;

  const metaLabelW = 72;
  const metaValX = rightCardX + 10 + metaLabelW;
  const metaValueW = rightCardWidth - metaLabelW - 14;
  const netDue = Math.max(0, (Number(invoice.totals?.netTotal) || 0) - (Number(invoice.paidAmount) || 0));
  const statusColor = isCancelled ? '#dc2626' : (netDue <= 0 ? '#0f766e' : '#b45309');
  const statusText = isCancelled ? 'CANCELLED' : (netDue <= 0 ? 'PAID' : `PAYMENT DUE (${formatCurrency(netDue)})`);

  const metaRows = [
    { label: 'Invoice No:', value: safeText(invoice.invoiceNumber, '-'), font: 'Helvetica-Bold', size: 8.5, color: '#0f172a' },
    { label: 'Date:', value: formatDate(invoice.invoiceDate), font: 'Helvetica', size: 7.5, color: '#0f172a' },
    { label: 'Payment Mode:', value: safeText(invoice.paymentType, 'Credit').toUpperCase(), font: 'Helvetica', size: 7.5, color: '#0f172a' },
    { label: 'Status:', value: statusText, font: 'Helvetica-Bold', size: 7.5, color: statusColor }
  ];

  let nextMetaY = currentY + 6;
  const positionedMetaRows = metaRows.map((row) => {
    const rowY = nextMetaY;
    const valH = measureTextHeight(doc, row.value, row.font, row.size, metaValueW);
    const rowStep = Math.max(14, Math.ceil(valH) + 4);
    nextMetaY += rowStep;
    return { ...row, y: rowY };
  });
  const rightPartyH = (nextMetaY + 4) - currentY;

  const partyCardHeight = Math.max(64, Math.ceil(leftPartyH), Math.ceil(rightPartyH));

  // Left Card: Customer Details
  doc.roundedRect(pageLeft, currentY, leftCardWidth, partyCardHeight, 4)
     .fillAndStroke('#ffffff', '#cbd5e1');

  doc.roundedRect(pageLeft, currentY, leftCardWidth, 15, 4).fill('#f1f5f9');
  doc.rect(pageLeft, currentY + 11, leftCardWidth, 4).fill('#f1f5f9');
  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#475569')
    .text('BILLED TO (BUYER DETAILS)', pageLeft + 10, currentY + 4, { width: leftInnerW });

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#0f172a')
    .text(custNameLine, pageLeft + 10, custNameY, { width: leftInnerW });

  if (custAddress) {
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor('#475569')
      .text(custAddress, pageLeft + 10, custAddrY, { width: leftInnerW, lineGap: 1.5 });
  }

  doc
    .font('Helvetica')
    .fontSize(7)
    .fillColor('#334155')
    .text(custMetaLine, pageLeft + 10, custMetaY, { width: leftInnerW });

  // Right Card: Invoice Details
  doc.roundedRect(rightCardX, currentY, rightCardWidth, partyCardHeight, 4)
     .fillAndStroke('#f8fafc', '#cbd5e1');

  positionedMetaRows.forEach((row) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#475569')
      .text(row.label, rightCardX + 10, row.y, { width: metaLabelW });
    doc
      .font(row.font)
      .fontSize(row.size)
      .fillColor(row.color)
      .text(row.value, metaValX, row.y, { width: metaValueW });
  });

  currentY += partyCardHeight + 8;
  doc.y = currentY;

  // 3. TABLE COLUMNS (Sum mathematically guaranteed to equal contentWidth)
  const baseColumns = [
    { key: 'qty', label: 'Qty', weight: 24, align: 'right' as const },
    { key: 'free', label: 'Fr', weight: 18, align: 'right' as const },
    { key: 'desc', label: 'Product Name', weight: 125, align: 'left' as const },
    { key: 'hsn', label: 'HSN', weight: 36, align: 'center' as const },
    { key: 'batch', label: 'Batch', weight: 48, align: 'center' as const },
    { key: 'expiry', label: 'Expiry', weight: 32, align: 'center' as const },
    { key: 'mrp', label: 'MRP', weight: 36, align: 'right' as const },
    { key: 'rate', label: 'Rate', weight: 36, align: 'right' as const },
    { key: 'disc', label: 'Disc%', weight: 28, align: 'center' as const },
    { key: 'net', label: 'Net', weight: 36, align: 'right' as const },
    { key: 'gst', label: 'GST%', weight: 26, align: 'center' as const },
    { key: 'total', label: 'Amount', weight: 45, align: 'right' as const }
  ];

  const totalWeight = baseColumns.reduce((sum, col) => sum + col.weight, 0);
  let runningWidth = 0;
  const columns = baseColumns.map((col, idx) => {
    if (idx === baseColumns.length - 1) {
      const lastW = Math.round((contentWidth - runningWidth) * 100) / 100;
      return { ...col, width: lastW };
    }
    const w = Math.round((col.weight / totalWeight) * contentWidth * 100) / 100;
    runningWidth += w;
    return { ...col, width: w };
  });

  const tableWidth = contentWidth;
  const headerHeight = 18;
  const rowHeight = 18;

  const drawHeader = () => {
    const y = doc.y;
    doc.rect(pageLeft, y, tableWidth, headerHeight).fill('#0f766e');
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff');
    let x = pageLeft;
    columns.forEach((col) => {
      const padX = col.width < 30 ? 2 : 3;
      doc.text(col.label, x + padX, y + 5, { width: col.width - (padX * 2), align: col.align });
      x += col.width;
    });
    doc.y = y + headerHeight;
  };

  drawHeader();

  const items = invoice.items || [];
  items.forEach((item: any, index: number) => {
    ensureSpace(doc, rowHeight, drawHeader);
    const y = doc.y;

    if (index % 2 === 0) {
      doc.rect(pageLeft, y, tableWidth, rowHeight).fill('#f8fafc');
    }

    doc.font('Helvetica').fontSize(7).fillColor('#0f172a');

    const pName = item.product?.productName ?? item.productName ?? item.name ?? '-';
    const pack = item.product?.pack ?? item.pack ?? '';
    const descText = pack ? `${pName} (${pack})` : pName;
    const hsn = item.product?.hsnCode ?? item.hsnCode ?? '-';

    let batch = item.product?.batchNo ?? item.batchNo ?? item.batchNumber ?? '-';
    let expiry = '-';
    if (item.batchAllocations?.length > 0) {
      const groupsMap: Record<string, { name: string; expiry: string; qtys: number[] }> = {};
      item.batchAllocations.forEach((alloc: any) => {
        const displayName = alloc.batchNo && alloc.batchNo !== 'UNNAMED' ? alloc.batchNo : 'No Batch #';
        const expiryStr = formatExpiryDate(alloc.expiryDate);
        const key = `${displayName}|${expiryStr}`;
        if (!groupsMap[key]) {
          groupsMap[key] = { name: displayName, expiry: expiryStr, qtys: [] };
        }
        groupsMap[key].qtys.push(Number(alloc.quantity) || 0);
      });
      const groups = Object.values(groupsMap);
      batch = groups.map((g) => {
        const displayQty = g.name === 'No Batch #' ? g.qtys.join('+') : g.qtys.reduce((sum, q) => sum + q, 0);
        return `${g.name} (${displayQty})`;
      }).join(', ');
      expiry = groups.map((g) => g.expiry).join(', ');
    } else {
      expiry = formatExpiryDate(item.product?.expiryDate ?? item.expiryDate);
    }

    const qty = item.quantitySold ?? item.quantity ?? 0;
    const free = item.freeQuantity ?? 0;
    const mrp = item.product?.newMRP ?? item.mrp ?? item.newMRP;
    const rate = Number(item.ratePerUnit ?? item.rate) || 0;
    const disc = Number(item.schemeDiscount ?? item.discountPercentage) || 0;
    const gst = Number(item.product?.gstPercentage ?? item.gstPercentage ?? item.gstRate) || 0;
    const taxable = Number(item.taxableAmount ?? (qty * rate)) || 0;
    const total = Number(item.totalAmount ?? (taxable * (1 + gst / 100))) || 0;
    const netRate = item.netRate != null && !isNaN(Number(item.netRate))
      ? Number(item.netRate)
      : (rate * (1 + gst / 100));

    const row = [
      String(qty),
      free > 0 ? String(free) : '0',
      descText,
      hsn,
      batch,
      expiry,
      mrp ? currency.format(Number(mrp) || 0) : '-',
      currency.format(rate),
      disc > 0 ? `${disc.toFixed(1)}%` : '0%',
      currency.format(netRate),
      `${gst}%`,
      currency.format(total)
    ];

    let x = pageLeft;
    columns.forEach((col, colIndex) => {
      drawCell(doc, row[colIndex], x, y, col.width, rowHeight, { align: col.align });
      x += col.width;
    });
    doc.y = y + rowHeight;
  });

  // 4. SUMMARY & TOTALS SECTION (Pre-measured so words, totals, and signatory never collide or orphan)
  const totalsWidth = 260;
  const totalsX = pageLeft + contentWidth - totalsWidth;
  const leftBoxWidth = contentWidth - totalsWidth - 10;

  const words = formatAmountInWords(invoice).toUpperCase();
  const wordsInnerW = leftBoxWidth - 16;
  const wordsH = measureTextHeight(doc, words, 'Helvetica-Bold', 7.5, wordsInnerW);
  const rawInvoiceNotes = typeof invoice.notes === 'string' ? invoice.notes.trim() : '';
  const safeInvoiceNotes = rawInvoiceNotes.length > 500
    ? `${rawInvoiceNotes.slice(0, 497)}...`
    : rawInvoiceNotes;
  const notesTitleOffset = safeInvoiceNotes ? Math.max(46, Math.ceil(22 + wordsH + 6)) : 0;
  const notesH = safeInvoiceNotes
    ? measureTextHeight(doc, safeInvoiceNotes, 'Helvetica', 6.5, wordsInnerW, { lineGap: 1.5 })
    : 0;
  const termsText =
    '1. Goods once sold will not be taken back without valid batch verification.\n' +
    '2. Subject to local jurisdiction only.\n' +
    '3. Discrepancy if any should be notified within 24 hours of receipt.';
  const termsTitleOffset = safeInvoiceNotes
    ? Math.ceil(notesTitleOffset + 10 + notesH + 6)
    : Math.max(50, Math.ceil(22 + wordsH + 8));
  const termsH = measureTextHeight(doc, termsText, 'Helvetica', 6, wordsInnerW, { lineGap: 2 });
  const leftNeededH = termsTitleOffset + 11 + termsH + 8;

  const isIGST = Boolean(invoice.isIGST || (Number(invoice.totals?.totalIGST) || 0) > 0);
  const rawStoredNet = Number(invoice.totals?.netTotal) || 0;
  const hasStoredRoundOff = (invoice.totals as any)?.roundOff !== undefined && (invoice.totals as any)?.roundOff !== null;
  const canonicalFinalTotal = Math.round(Number((invoice.totals as any)?.finalTotal ?? rawStoredNet));
  const canonicalRoundOff = hasStoredRoundOff
    ? (Number((invoice.totals as any).roundOff) || 0)
    : Math.round((canonicalFinalTotal - rawStoredNet) * 100) / 100;

  const totalDiscountVal = Number(invoice.totals?.totalDiscount) || 0;
  const totalTaxableVal = Number(invoice.totals?.totalTaxable) || 0;
  const baseAmountVal = Number(invoice.totals?.baseAmount) > 0
    ? Number(invoice.totals?.baseAmount)
    : Math.round((totalTaxableVal + totalDiscountVal) * 100) / 100;

  const totals: Array<[string, number | undefined]> = [
    ...(totalDiscountVal > 0
      ? ([
          ['Subtotal', baseAmountVal],
          ['Total Discount', totalDiscountVal]
        ] as Array<[string, number | undefined]>)
      : []),
    ['Taxable Amount', totalTaxableVal],
    ...(isIGST
      ? ([['IGST', invoice.totals?.totalIGST ?? invoice.totals?.totalGST]] as Array<[string, number | undefined]>)
      : ([
          ['CGST', invoice.totals?.totalCGST],
          ['SGST', invoice.totals?.totalSGST]
        ] as Array<[string, number | undefined]>)),
    ['Round Off', canonicalRoundOff],
    ['Grand Total', canonicalFinalTotal]
  ];

  const totalsRowH = 17;
  const visibleTotals = totals.filter(([label, value]) => {
    const numVal = Number(value) || 0;
    if (label === 'Total Discount' && numVal <= 0) return false;
    if (label === 'Round Off' && numVal === 0) return false;
    return true;
  });
  const totalsTableHeight = visibleTotals.reduce((h, [label]) => h + (label === 'Grand Total' ? 20 : totalsRowH), 0);
  const leftBoxHeight = Math.max(110, Math.ceil(leftNeededH), totalsTableHeight);

  const signFirmText = distributor.firmName ? `For ${distributor.firmName}` : 'Authorized Signatory';
  const signFirmH = measureTextHeight(doc, signFirmText, 'Helvetica-Bold', 7.5, totalsWidth, { align: 'center' });
  const signOffset = Math.max(24, Math.ceil(signFirmH) + 12);
  const signBlockH = 8 + signOffset + 12;

  ensureSpace(doc, 6 + leftBoxHeight + signBlockH + 8);
  doc.moveDown(0.5);

  const totalsStartY = doc.y;

  // Left Box: Amount in Words, Optional Notes & Terms
  doc.roundedRect(pageLeft, totalsStartY, leftBoxWidth, leftBoxHeight, 4)
     .fillAndStroke('#ffffff', '#cbd5e1');

  // Amount in Words sub-header
  doc.roundedRect(pageLeft, totalsStartY, leftBoxWidth, 16, 4).fill('#f1f5f9');
  doc.rect(pageLeft, totalsStartY + 12, leftBoxWidth, 4).fill('#f1f5f9');
  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#475569')
    .text('AMOUNT IN WORDS', pageLeft + 8, totalsStartY + 4, { width: wordsInnerW });

  doc
    .font('Helvetica-Bold')
    .fontSize(7.5)
    .fillColor('#0f172a')
    .text(words, pageLeft + 8, totalsStartY + 22, { width: wordsInnerW });

  if (safeInvoiceNotes) {
    doc
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .fillColor('#475569')
      .text('Notes:', pageLeft + 8, totalsStartY + notesTitleOffset, { width: wordsInnerW });
    doc
      .font('Helvetica')
      .fontSize(6.5)
      .fillColor('#1e293b')
      .text(safeInvoiceNotes, pageLeft + 8, totalsStartY + notesTitleOffset + 10, {
        width: wordsInnerW,
        lineGap: 1.5
      });
  }

  // Terms & Conditions
  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#64748b')
    .text('Terms & Conditions:', pageLeft + 8, totalsStartY + termsTitleOffset, { width: wordsInnerW });
  doc
    .font('Helvetica')
    .fontSize(6)
    .fillColor('#475569')
    .text(termsText, pageLeft + 8, totalsStartY + termsTitleOffset + 11, {
      width: wordsInnerW,
      lineGap: 2
    });

  // Right Box: Financial Breakdown (Aligned flush with right edge of table!)
  let currentTotalsY = totalsStartY;
  const labelColW = 125;
  const valColW = totalsWidth - labelColW;

  visibleTotals.forEach(([label, value]) => {
    const isNet = label === 'Grand Total';
    const isDisc = label === 'Total Discount';
    const isRound = label === 'Round Off';
    const numVal = Number(value) || 0;

    if (isNet) {
      doc.rect(totalsX, currentTotalsY, totalsWidth, 20)
         .fillAndStroke('#ecfdf5', '#0f766e');
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0f766e');
      drawCell(doc, 'Net Amount Payable', totalsX, currentTotalsY, labelColW, 20, { align: 'left' });
      drawCell(doc, formatCurrency(numVal), totalsX + labelColW, currentTotalsY, valColW, 20, { align: 'right' });
      currentTotalsY += 20;
    } else {
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor(isDisc ? '#dc2626' : '#0f172a');
      const formattedVal = isDisc
        ? `-Rs. ${currency.format(numVal)}`
        : isRound
          ? (numVal >= 0 ? `+Rs. ${currency.format(numVal)}` : `-Rs. ${currency.format(Math.abs(numVal))}`)
          : formatCurrency(numVal);

      drawCell(doc, String(label), totalsX, currentTotalsY, labelColW, totalsRowH, { align: 'left' });
      drawCell(doc, formattedVal, totalsX + labelColW, currentTotalsY, valColW, totalsRowH, { align: 'right' });
      currentTotalsY += totalsRowH;
    }
  });

  // Signatory Box
  const signY = Math.max(totalsStartY + leftBoxHeight, currentTotalsY) + 8;
  doc
    .font('Helvetica-Bold')
    .fontSize(7.5)
    .fillColor('#334155')
    .text(signFirmText, totalsX, signY, {
      width: totalsWidth,
      align: 'center'
    });

  doc
    .font('Helvetica')
    .fontSize(6.5)
    .fillColor('#64748b')
    .text('Authorized Signatory', totalsX, signY + signOffset, {
      width: totalsWidth,
      align: 'center'
    });

  // Bottom Footer (temporarily clear bottom margin so PDFKit never emits a spurious blank overflow page)
  doc
    .moveTo(pageLeft, doc.page.height - 28)
    .lineTo(pageLeft + contentWidth, doc.page.height - 28)
    .stroke('#e2e8f0');

  const prevBottomMargin = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  try {
    doc
      .font('Helvetica')
      .fontSize(6.5)
      .fillColor('#94a3b8')
      .text(
        `Computer Generated Tax Invoice  |  Generated on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}  |  Powered by Bharat Enterprise`,
        pageLeft,
        doc.page.height - 22,
        {
          width: contentWidth,
          align: 'center',
          lineBreak: false
        }
      );
  } finally {
    doc.page.margins.bottom = prevBottomMargin;
  }
}


async function getDistributorByTenantId(invoice: IInvoice, tenantId: unknown): Promise<IDistributorSnapshot> {
  const snap = invoice.distributor;

  // Authoritative snapshot: if the invoice has its own distributor details, strictly honor them
  if (snap && typeof snap === 'object' && snap.firmName) {
    return {
      firmName: snap.firmName,
      firmAddress: snap.firmAddress || '',
      firmPhone: snap.firmPhone || '',
      firmGSTIN: snap.firmGSTIN || '',
      firmDL: snap.firmDL || '',
      paymentInformation: snap.paymentInformation?.enabled ? snap.paymentInformation : undefined
    };
  }

  // Fallback ONLY for legacy invoices created before distributor snapshotting existed
  const admin = await Admin.findById(tenantId).lean() as any;

  return {
    firmName: snap?.firmName || admin?.firmName || '',
    firmAddress: snap?.firmAddress || admin?.firmAddress || '',
    firmPhone: snap?.firmPhone || admin?.firmPhone || '',
    firmGSTIN: snap?.firmGSTIN || admin?.firmGSTIN || '',
    firmDL: snap?.firmDL || admin?.firmDL || '',
    paymentInformation: snap?.paymentInformation?.enabled ? snap.paymentInformation : (admin?.paymentInformation?.enabled ? admin.paymentInformation : undefined)
  };
}

async function getDistributor(invoice: IInvoice, req: AuthenticatedRequest): Promise<IDistributorSnapshot> {
  const tenantId = getTenantId(req);
  return getDistributorByTenantId(invoice, tenantId);
}

exports.exportInvoices = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const format = singleQueryValue(req.query.format as QueryValue).toLowerCase() || 'excel';
    const query = buildInvoiceQuery(req);

    if ('error' in query) {
      return res.status(400).json({ success: false, message: query.error });
    }

    const totalMatching = await Invoice.countDocuments(query);
    if (totalMatching === 0) {
      return res.status(404).json({
        success: false,
        message: 'No invoices found for export'
      });
    }
    if (totalMatching > MAX_EXPORT_RECORDS) {
      return res.status(400).json({
        success: false,
        message: `Export exceeds the maximum supported limit of ${MAX_EXPORT_RECORDS} invoices. Please narrow your date range or filters.`
      });
    }

    const invoices = await Invoice.find(query).sort({ invoiceDate: -1, createdAt: -1, _id: -1 }).lean() as IInvoice[];

    // Fetch firm info for export headers
    const tenantId = getTenantId(req);
    const admin = await Admin.findById(tenantId).lean();
    const firmName = admin?.firmName || '';

    // Build date range label
    const startDateStr = singleQueryValue(req.query.startDate as QueryValue);
    const endDateStr = singleQueryValue(req.query.endDate as QueryValue);
    const dateRange = formatDateRange(startDateStr || undefined, endDateStr || undefined);

    const exportOptions = { firmName, dateRange };
    const safeStamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

    if (format === 'excel') {
      const buffer = await generateInvoiceExcel(invoices, exportOptions);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="invoices_${safeStamp}.xlsx"`);
      return res.send(buffer);
    }

    if (format === 'csv') {
      const csvContent = generateInvoiceCSV(invoices);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="invoices_${safeStamp}.csv"`);
      return res.send(csvContent);
    }

    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="invoices_${safeStamp}.pdf"`);

      const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: false });
      doc.on('error', next);
      doc.pipe(res);
      drawBulkInvoicePDF(doc, invoices, exportOptions);
      return doc.end();
    }

    return res.status(400).json({
      success: false,
      message: 'Invalid export format. Supported: excel, csv, pdf'
    });
  } catch (error) {
    return next(error);
  }
};

exports.generateSingleInvoicePDF = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const tenantId = getTenantId(req);
    const invoice = await Invoice.findOne({ _id: req.params.id, tenantId }).lean() as IInvoice | null;

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    const distributor = await getDistributor(invoice, req);
    const safeInvNum = String(invoice.invoiceNumber || req.params.id || 'invoice').replace(/[^a-zA-Z0-9._-]/g, '_');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice_${safeInvNum}.pdf"`);

    const doc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 30, bufferPages: false });
    doc.on('error', next);
    doc.pipe(res);
    drawSingleInvoicePDF(doc, invoice, distributor);
    return doc.end();
  } catch (error) {
    return next(error);
  }
};

exports.drawSingleInvoicePDF = drawSingleInvoicePDF;
exports.getDistributorByTenantId = getDistributorByTenantId;
