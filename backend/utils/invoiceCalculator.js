/**
 * Round to 2 decimal places safely (sign-symmetric, avoids JS floating point drift)
 * @param {number} num - Number to round
 * @returns {number} Rounded number
 */
const round = (num) => {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.sign(n) * Math.round((Math.abs(n) + 1e-10) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

/**
 * Calculate invoice / credit-note item amounts
 * Uses residual SGST split (sgst = gst - cgst) so cgst + sgst === gstAmount always.
 * @param {number} quantity - Quantity sold/returned
 * @param {number} rate - Rate per unit
 * @param {number} gstPercentage - GST percentage (0, 5, 12, 18, 28)
 * @param {number} discountPercentage - Scheme discount percentage
 * @param {boolean} isIGST - Whether this is an inter-state (IGST) line item
 * @returns {object} Calculated amounts
 */
const calculateItemAmounts = (quantity, rate, gstPercentage, discountPercentage = 0, isIGST = false) => {
  const qty = Number(quantity) || 0;
  const unitRate = Number(rate) || 0;
  const gstPct = Number(gstPercentage) || 0;
  const discPct = Number(discountPercentage) || 0;

  const baseAmount = round(qty * unitRate);
  const discountAmount = round((baseAmount * discPct) / 100);
  const taxableAmount = round(baseAmount - discountAmount);
  const gstAmount = round((taxableAmount * gstPct) / 100);
  const cgstAmount = isIGST ? 0 : round(gstAmount / 2);
  const sgstAmount = isIGST ? 0 : round(gstAmount - cgstAmount);
  const igstAmount = isIGST ? gstAmount : 0;
  const totalAmount = round(taxableAmount + gstAmount);

  return {
    baseAmount,
    discountAmount,
    taxableAmount,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount
  };
};

/**
 * Calculate canonical rounded invoice totals from items.
 * netTotal (and finalTotal alias) is rounded to the nearest integer rupee
 * (e.g. 6054.60 -> 6055, roundOff: +0.40) and serves as the canonical accounting payable total.
 * @param {array} items - Array of invoice items with calculated amounts
 * @returns {object} Invoice totals
 */
const calculateInvoiceTotals = (items) => {
  const totals = (items || []).reduce((acc, item) => {
    acc.baseAmount += Number(item.baseAmount) || 0;
    acc.totalDiscount += Number(item.discountAmount) || 0;
    acc.totalTaxable += Number(item.taxableAmount) || 0;
    acc.totalGST += Number(item.gstAmount) || 0;
    acc.totalCGST += Number(item.cgstAmount) || 0;
    acc.totalSGST += Number(item.sgstAmount) || 0;
    acc.totalIGST += Number(item.igstAmount) || 0;
    acc.rawNetTotal += Number(item.totalAmount) || 0;
    return acc;
  }, {
    baseAmount: 0,
    totalDiscount: 0,
    totalTaxable: 0,
    totalGST: 0,
    totalCGST: 0,
    totalSGST: 0,
    totalIGST: 0,
    rawNetTotal: 0
  });

  Object.keys(totals).forEach((key) => {
    totals[key] = round(totals[key]);
  });

  const netTotal = Math.round(totals.rawNetTotal);
  const roundOff = round(netTotal - totals.rawNetTotal);

  return {
    ...totals,
    roundOff,
    netTotal,
    finalTotal: netTotal
  };
};

/**
 * Calculate canonical rounded credit note totals from items.
 * netTotal is rounded to the nearest integer rupee with explicit rawNetTotal and roundOff.
 * @param {array} items - Array of credit note items with calculated amounts
 * @returns {object} Credit note totals
 */
const calculateCreditNoteTotals = (items) => {
  const totals = (items || []).reduce((acc, item) => {
    acc.totalTaxable += Number(item.taxableAmount) || 0;
    acc.totalGST += Number(item.gstAmount) || 0;
    acc.totalCGST += Number(item.cgstAmount) || 0;
    acc.totalSGST += Number(item.sgstAmount) || 0;
    acc.totalIGST += Number(item.igstAmount) || 0;
    acc.rawNetTotal += Number(item.totalAmount) || 0;
    return acc;
  }, {
    totalTaxable: 0,
    totalGST: 0,
    totalCGST: 0,
    totalSGST: 0,
    totalIGST: 0,
    rawNetTotal: 0
  });

  Object.keys(totals).forEach((key) => {
    totals[key] = round(totals[key]);
  });

  const netTotal = Math.round(totals.rawNetTotal);
  const roundOff = round(netTotal - totals.rawNetTotal);

  return {
    ...totals,
    roundOff,
    netTotal
  };
};

module.exports = {
  calculateItemAmounts,
  calculateInvoiceTotals,
  calculateCreditNoteTotals,
  round
};
