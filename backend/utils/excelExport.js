const ExcelJS = require('exceljs');

const formatISTDate = (dateValue) => {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
};

/**
 * Generate beautifully formatted Excel export for invoices
 * @param {Array} invoices - Array of invoice objects
 * @param {Object} options - Export options (firmName, dateRange, etc.)
 * @returns {Promise<Buffer>} Excel file buffer
 */
const generateInvoiceExcel = async (invoices, options = {}) => {
  const workbook = new ExcelJS.Workbook();
  
  // Set workbook properties
  workbook.creator = 'Bharat Enterprise Billing System';
  workbook.created = new Date();
  workbook.modified = new Date();
  
  // Create main sheet
  const sheet = workbook.addWorksheet('Invoices', {
    properties: { tabColor: { argb: 'FF10B981' } }
  });

  // --- Firm name & date range header rows ---
  let headerRowsCount = 0;

  if (options.firmName) {
    sheet.mergeCells('A1:L1');
    const firmCell = sheet.getCell('A1');
    firmCell.value = options.firmName;
    firmCell.font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
    firmCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(1).height = 30;
    headerRowsCount = 1;
  }

  if (options.dateRange) {
    const dateRowNum = headerRowsCount + 1;
    sheet.mergeCells(`A${dateRowNum}:L${dateRowNum}`);
    const dateCell = sheet.getCell(`A${dateRowNum}`);
    dateCell.value = `Period: ${options.dateRange}`;
    dateCell.font = { size: 10, color: { argb: 'FF475569' }, italic: true };
    dateCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(dateRowNum).height = 20;
    headerRowsCount = dateRowNum;
  }

  // Add an empty spacer row if we have header rows
  if (headerRowsCount > 0) {
    headerRowsCount += 1;
    sheet.getRow(headerRowsCount).height = 8;
  }

  // Column definitions (set widths; headers will be added manually)
  sheet.columns = [
    { key: 'invoiceNumber', width: 15 },
    { key: 'invoiceDate', width: 12 },
    { key: 'customerName', width: 25 },
    { key: 'phone', width: 15 },
    { key: 'gstin', width: 18 },
    { key: 'itemCount', width: 10 },
    { key: 'subtotal', width: 15 },
    { key: 'gst', width: 12 },
    { key: 'discount', width: 12 },
    { key: 'netTotal', width: 15 },
    { key: 'paymentType', width: 12 },
    { key: 'status', width: 12 }
  ];

  // Data column header row (after firm/date rows)
  const columnHeaderRowNum = headerRowsCount + 1;
  const columnHeaders = ['Invoice #', 'Date', 'Customer', 'Phone', 'GSTIN', 'Items', 'Subtotal', 'GST', 'Discount', 'Net Total', 'Payment', 'Status'];
  const headerRow = sheet.getRow(columnHeaderRowNum);
  columnHeaders.forEach((h, i) => { headerRow.getCell(i + 1).value = h; });
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF059669' } // Emerald-600
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 25;

  // Freeze pane below the column header row
  sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: columnHeaderRowNum }];

  // Add data rows
  invoices.forEach((invoice, index) => {
    const isCancelled = invoice.status === 'Cancelled';

    const row = sheet.addRow({
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: formatISTDate(invoice.invoiceDate),
      customerName: invoice.customer?.customerName || 'N/A',
      phone: invoice.customer?.phone || '',
      gstin: invoice.customer?.gstin || '',
      itemCount: invoice.items?.length || 0,
      subtotal: invoice.totals?.totalTaxable || 0,
      gst: (invoice.totals?.totalCGST || 0) + (invoice.totals?.totalSGST || 0) + (invoice.totals?.totalIGST || 0),
      discount: invoice.totals?.totalDiscount || 0,
      netTotal: invoice.totals?.netTotal || 0,
      paymentType: invoice.paymentType || 'Credit',
      status: invoice.status || 'Created'
    });

    // Cancelled rows: red background + red text for entire row
    if (isCancelled) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFEE2E2' } // Red-100
      };
      row.font = { color: { argb: 'FFDC2626' }, bold: false }; // Red-600
    } else if (index % 2 === 0) {
      // Alternate row colors for non-cancelled
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF3F4F6' } // Gray-100
      };
    }

    // Format currency cells
    ['subtotal', 'gst', 'discount', 'netTotal'].forEach(key => {
      const cell = row.getCell(key);
      cell.numFmt = '₹#,##0.00';
      cell.alignment = { horizontal: 'right' };
    });

    // Center align some columns
    ['invoiceDate', 'itemCount', 'paymentType', 'status'].forEach(key => {
      row.getCell(key).alignment = { horizontal: 'center' };
    });

    // Color code status
    const statusCell = row.getCell('status');
    switch (invoice.status) {
      case 'Created':
        statusCell.font = { color: { argb: 'FF2563EB' }, bold: true }; // Blue
        break;
      case 'Printed':
        statusCell.font = { color: { argb: 'FF059669' }, bold: true }; // Green
        break;
      case 'Cancelled':
        statusCell.font = { color: { argb: 'FFDC2626' }, bold: true }; // Red
        break;
    }

    // Color code payment type (cancelled rows stay red)
    if (!isCancelled) {
      const paymentCell = row.getCell('paymentType');
      paymentCell.font = {
        color: { argb: invoice.paymentType === 'Cash' ? 'FF059669' : 'FF2563EB' },
        bold: true
      };
    }
  });

  // Add borders to all data cells (skip firm/date header rows)
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber < columnHeaderRowNum) return; // Skip firm/date rows
    row.eachCell({ includeEmpty: false }, (cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        right: { style: 'thin', color: { argb: 'FFD1D5DB' } }
      };
    });
  });

  // Add summary sheet
  const summarySheet = workbook.addWorksheet('Summary', {
    properties: { tabColor: { argb: 'FF3B82F6' } }
  });

  // Calculate totals — exclude cancelled invoices from financial figures
  const activeInvoices = invoices.filter(inv => inv.status !== 'Cancelled');
  const cancelledCount = invoices.length - activeInvoices.length;
  const totalInvoices = invoices.length;
  const totalAmount = activeInvoices.reduce((sum, inv) => sum + (inv.totals?.netTotal || 0), 0);
  const totalCash = activeInvoices.filter(inv => inv.paymentType === 'Cash').length;
  const totalCredit = activeInvoices.filter(inv => inv.paymentType === 'Credit').length;
  const totalGST = activeInvoices.reduce((sum, inv) => 
    sum + (inv.totals?.totalCGST || 0) + (inv.totals?.totalSGST || 0) + (inv.totals?.totalIGST || 0), 0
  );

  // Add summary title
  summarySheet.mergeCells('A1:B1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = options.firmName ? `📊 ${options.firmName} — Invoice Summary` : '📊 Invoice Summary';
  titleCell.font = { bold: true, size: 16, color: { argb: 'FF1F2937' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  summarySheet.getRow(1).height = 30;

  // Add summary data
  const summaryData = [
    ['', ''], // Empty row
    ...(options.dateRange ? [['Period', options.dateRange]] : []),
    ['Total Invoices', totalInvoices],
    ['Active Invoices', activeInvoices.length],
    ['Cancelled Invoices', cancelledCount],
    ['', ''],
    ['Total Amount (excl. cancelled)', totalAmount],
    ['Total GST Collected (excl. cancelled)', totalGST],
    ['Cash Payments', totalCash],
    ['Credit Payments', totalCredit],
    ['', ''],
    ['Generated On', new Date()]
  ];

  summaryData.forEach(([label, value], index) => {
    const row = summarySheet.addRow([label, value]);
    
    if (label) {
      row.getCell(1).font = { bold: true, size: 11 };
      row.getCell(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE5E7EB' }
      };
    }

    // Cancelled row: red styling in summary
    if (label === 'Cancelled Invoices' && value > 0) {
      row.getCell(2).font = { bold: true, color: { argb: 'FFDC2626' }, size: 12 };
    } else if (typeof value === 'number') {
      row.getCell(2).numFmt = label.includes('Amount') || label.includes('GST') 
        ? '₹#,##0.00' 
        : '#,##0';
      row.getCell(2).font = { bold: true, color: { argb: 'FF059669' }, size: 12 };
    }

    if (value instanceof Date) {
      row.getCell(2).numFmt = 'dd mmm yyyy hh:mm AM/PM';
    }
  });

  summarySheet.columns = [
    { width: 35 },
    { width: 20 }
  ];

  // Generate buffer
  const buffer = await workbook.xlsx.writeBuffer();
  return buffer;
};

/**
 * Generate CSV export (simple format)
 * @param {Array} invoices - Array of invoice objects
 * @returns {String} CSV string
 */
const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

const formatISTDateTime = (dateValue) => {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
};

const escapeCSVCell = (cell, isNumeric = false) => {
  if (cell === null || cell === undefined) return '""';
  let str = String(cell);
  if (!isNumeric && FORMULA_TRIGGER_RE.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const generateInvoiceCSV = (invoices) => {
  const headers = [
    'Invoice Number',
    'Date',
    'Customer',
    'Phone',
    'GSTIN',
    'Items',
    'Subtotal',
    'GST',
    'Discount',
    'Net Total',
    'Payment Type',
    'Status'
  ];

  const NUMERIC_COL_INDEXES = new Set([5, 6, 7, 8, 9]);

  const rows = invoices.map(inv => [
    inv.invoiceNumber || '',
    formatISTDate(inv.invoiceDate),
    inv.customer?.customerName || 'N/A',
    inv.customer?.phone || '',
    inv.customer?.gstin || '',
    Number(inv.items?.length) || 0,
    Number(inv.totals?.totalTaxable) || 0,
    (Number(inv.totals?.totalCGST) || 0) + (Number(inv.totals?.totalSGST) || 0) + (Number(inv.totals?.totalIGST) || 0),
    Number(inv.totals?.totalDiscount) || 0,
    Number(inv.totals?.netTotal) || 0,
    inv.paymentType || 'Credit',
    inv.status || 'Created'
  ]);

  const csvContent = [
    headers.map(h => escapeCSVCell(h, false)).join(','),
    ...rows.map(row => row.map((cell, idx) => escapeCSVCell(cell, NUMERIC_COL_INDEXES.has(idx))).join(','))
  ].join('\r\n');

  return `\uFEFF${csvContent}`;
};

module.exports = {
  generateInvoiceExcel,
  generateInvoiceCSV
};
