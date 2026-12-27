const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const convertToWords = (num) => {
  if (!Number.isFinite(num) || num <= 0) return '';

  if (num < 20) {
    return ones[num];
  }

  if (num < 100) {
    return tens[Math.floor(num / 10)] + (num % 10 ? ' ' + ones[num % 10] : '');
  }

  if (num < 1000) {
    return ones[Math.floor(num / 100)] + ' Hundred' + (num % 100 ? ' ' + convertToWords(num % 100) : '');
  }

  if (num < 100000) {
    return convertToWords(Math.floor(num / 1000)) + ' Thousand' + (num % 1000 ? ' ' + convertToWords(num % 1000) : '');
  }

  if (num < 10000000) {
    return convertToWords(Math.floor(num / 100000)) + ' Lakh' + (num % 100000 ? ' ' + convertToWords(num % 100000) : '');
  }

  return convertToWords(Math.floor(num / 10000000)) + ' Crore' + (num % 10000000 ? ' ' + convertToWords(num % 10000000) : '');
};

/**
 * Convert number to words (Indian numbering system)
 * Safe against NaN, undefined, Infinity, negatives, tiny rounding-to-zero, and scientific notation.
 * @param {number} num - Number to convert
 * @returns {string} Number in words
 */
const numberToWords = (num) => {
  const n = Number(num);
  if (!Number.isFinite(n)) return 'Zero Rupees Only';

  const isNegative = n < 0;
  const absVal = Math.abs(n);

  // Guard astronomical values where Number precision / recursion degrades
  if (absVal >= 1e15) {
    const formatted = Math.round(absVal).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    return `${isNegative ? 'Minus ' : ''}${formatted} Rupees Only`;
  }

  const totalPaise = Math.round((absVal + 1e-10) * 100);
  if (totalPaise === 0) return 'Zero Rupees Only';

  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  let result = '';
  if (rupees > 0) {
    const rupeesInWords = convertToWords(rupees);
    if (rupeesInWords) {
      result = rupeesInWords + ' Rupees';
    }
  }

  if (paise > 0) {
    const paiseInWords = convertToWords(paise);
    if (paiseInWords) {
      result += (result ? ' and ' : '') + paiseInWords + ' Paise';
    }
  }

  if (!result) return 'Zero Rupees Only';
  return `${isNegative ? 'Minus ' : ''}${result} Only`;
};

module.exports = { numberToWords };
