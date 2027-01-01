/**
 * Frontend Exact BigInt Integer-Paise Financial Arithmetic Mirror
 *
 * Bit-for-bit mirror of backend/utils/paiseMath.ts so live UI previews on
 * DebitNoteCreatePage match backend totals down to 0 paise.
 */

export const MAX_DECIMAL_STRING_LENGTH = 32;
export const MAX_RUPEE_AMOUNT = 99_999_999_999.99;
export const MAX_PAISE_BIGINT = 9_999_999_999_999n;
export const MAX_QUANTITY = 1_000_000_000;

const STRICT_DECIMAL_RE = /^[+-]?\d+(?:\.\d+)?$/;

export function roundHalfAwayFromZeroDiv(numerator, denominator) {
  if (denominator <= 0n) {
    throw new Error('Denominator must be a positive integer');
  }
  if (numerator === 0n) return 0n;
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const quotient = (absNum * 2n + denominator) / (denominator * 2n);
  return sign * quotient;
}

export function parseDecimalStringToPaiseBigInt(raw) {
  if (typeof raw !== 'string') {
    throw new Error('Monetary decimal value must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error('Monetary value cannot be empty');
  }
  if (trimmed.length > MAX_DECIMAL_STRING_LENGTH) {
    throw new Error(`Monetary string exceeds maximum length of ${MAX_DECIMAL_STRING_LENGTH}`);
  }
  if (!STRICT_DECIMAL_RE.test(trimmed)) {
    throw new Error(`Invalid decimal monetary format: "${trimmed}"`);
  }

  let sign = 1n;
  let unsigned = trimmed;
  if (unsigned.startsWith('-')) {
    sign = -1n;
    unsigned = unsigned.slice(1);
  } else if (unsigned.startsWith('+')) {
    unsigned = unsigned.slice(1);
  }

  const dotIdx = unsigned.indexOf('.');
  const intPart = dotIdx === -1 ? unsigned : unsigned.slice(0, dotIdx);
  const fracPart = dotIdx === -1 ? '' : unsigned.slice(dotIdx + 1);

  const intBig = BigInt(intPart);
  let paiseAbs;

  if (fracPart.length === 0) {
    paiseAbs = intBig * 100n;
  } else if (fracPart.length === 1) {
    paiseAbs = intBig * 100n + BigInt(fracPart) * 10n;
  } else if (fracPart.length === 2) {
    paiseAbs = intBig * 100n + BigInt(fracPart);
  } else {
    const scale = 10n ** BigInt(fracPart.length - 2);
    const roundedFracPaise = roundHalfAwayFromZeroDiv(BigInt(fracPart), scale);
    paiseAbs = intBig * 100n + roundedFracPaise;
  }

  if (paiseAbs > MAX_PAISE_BIGINT) {
    throw new Error(`Monetary value exceeds maximum bound of ₹${MAX_RUPEE_AMOUNT.toFixed(2)}`);
  }

  return paiseAbs === 0n ? 0n : sign * paiseAbs;
}

export function toPaiseBigInt(value) {
  if (typeof value === 'bigint') {
    const abs = value < 0n ? -value : value;
    if (abs > MAX_PAISE_BIGINT) {
      throw new Error('Monetary paise value exceeds maximum bound');
    }
    return value;
  }
  if (typeof value === 'string') {
    return parseDecimalStringToPaiseBigInt(value);
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0n;
  }
  if (Math.abs(value) > MAX_RUPEE_AMOUNT) {
    throw new Error(`Monetary value exceeds maximum bound of ₹${MAX_RUPEE_AMOUNT.toFixed(2)}`);
  }
  return parseDecimalStringToPaiseBigInt(value.toFixed(6));
}

export function fromPaiseBigInt(paise) {
  const abs = paise < 0n ? -paise : paise;
  if (abs > MAX_PAISE_BIGINT || abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Paise value exceeds safe numeric boundary');
  }
  const val = Number(paise) / 100;
  return Object.is(val, -0) ? 0 : val;
}

export function fromAggregatePaiseBigInt(paise) {
  const abs = paise < 0n ? -paise : paise;
  if (abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Aggregate paise total exceeds JS safe integer boundary');
  }
  const val = Number(paise) / 100;
  return Object.is(val, -0) ? 0 : val;
}

export function proratePaiseBigInt(originalPaise, cumulativeQty, totalQty) {
  if (totalQty <= 0n) return 0n;
  if (cumulativeQty <= 0n) return 0n;
  if (cumulativeQty >= totalQty) return originalPaise;
  return roundHalfAwayFromZeroDiv(originalPaise * cumulativeQty, totalQty);
}

export function parsePaiseString(str) {
  if (typeof str === 'bigint') return str;
  if (!str) return 0n;
  try {
    return BigInt(String(str));
  } catch {
    return 0n;
  }
}

/**
 * Mirrors backend allocateLineReturnPaise using exact BigInt cumulative residual allocation.
 * Paid quantity strictly drives monetary allocation; free-only returns yield exact 0n.
 */
export function allocateLineReturnPreview({
  originalLine,
  prevReturned = {},
  returnPaidQty = 0,
  isIGST = false
}) {
  const paidQtyNum = Math.max(0, Math.floor(Number(returnPaidQty) || 0));
  if (paidQtyNum === 0) {
    return {
      paise: {
        subtotalPaise: 0n,
        discountPaise: 0n,
        taxablePaise: 0n,
        gstPaise: 0n,
        cgstPaise: 0n,
        sgstPaise: 0n,
        igstPaise: 0n,
        totalPaise: 0n
      },
      rupees: {
        subtotalAmount: 0,
        discountAmount: 0,
        taxableAmount: 0,
        gstAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalAmount: 0
      }
    };
  }

  const origQty = BigInt(Math.max(1, Math.floor(Number(originalLine.quantity) || 1)));
  const ratePaise = toPaiseBigInt(Number(originalLine.purchaseRate ?? originalLine.rate ?? 0));
  const origSubtotal = ratePaise * origQty;
  const origTaxable = toPaiseBigInt(
    originalLine.taxableAmount != null ? Number(originalLine.taxableAmount) : fromPaiseBigInt(origSubtotal)
  );
  const origGst = toPaiseBigInt(Number(originalLine.gstAmount) || 0);
  const origCgst = toPaiseBigInt(Number(originalLine.cgstAmount) || 0);
  const origIgst = toPaiseBigInt(Number(originalLine.igstAmount) || 0);

  const prevPaidQty = BigInt(Math.max(0, Number(prevReturned.returnedPaid) || 0));
  const prevSubtotal = parsePaiseString(prevReturned.returnedSubtotalPaise);
  const prevTaxable = parsePaiseString(prevReturned.returnedTaxablePaise);
  const prevGst = parsePaiseString(prevReturned.returnedGstPaise);
  const prevCgst = parsePaiseString(prevReturned.returnedCgstPaise);

  const cumPaidQty = prevPaidQty + BigInt(paidQtyNum);
  const cappedCumQty = cumPaidQty > origQty ? origQty : cumPaidQty;

  const targetSubtotal = proratePaiseBigInt(origSubtotal, cappedCumQty, origQty);
  const targetTaxable = proratePaiseBigInt(origTaxable, cappedCumQty, origQty);
  const targetGst = proratePaiseBigInt(origGst, cappedCumQty, origQty);

  const subtotalPaise = targetSubtotal > prevSubtotal ? targetSubtotal - prevSubtotal : 0n;
  const taxablePaise = targetTaxable > prevTaxable ? targetTaxable - prevTaxable : 0n;
  const discountPaise = subtotalPaise > taxablePaise ? subtotalPaise - taxablePaise : 0n;
  const gstPaise = targetGst > prevGst ? targetGst - prevGst : 0n;

  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;

  if (isIGST || origIgst > 0n) {
    igstPaise = gstPaise;
  } else {
    const targetCgst = proratePaiseBigInt(origCgst, cappedCumQty, origQty);
    cgstPaise = targetCgst > prevCgst ? targetCgst - prevCgst : 0n;
    sgstPaise = gstPaise > cgstPaise ? gstPaise - cgstPaise : 0n;
  }

  const totalPaise = taxablePaise + gstPaise;

  return {
    paise: {
      subtotalPaise,
      discountPaise,
      taxablePaise,
      gstPaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      totalPaise
    },
    rupees: {
      subtotalAmount: fromPaiseBigInt(subtotalPaise),
      discountAmount: fromPaiseBigInt(discountPaise),
      taxableAmount: fromPaiseBigInt(taxablePaise),
      gstAmount: fromPaiseBigInt(gstPaise),
      cgstAmount: fromPaiseBigInt(cgstPaise),
      sgstAmount: fromPaiseBigInt(sgstPaise),
      igstAmount: fromPaiseBigInt(igstPaise),
      totalAmount: fromPaiseBigInt(totalPaise)
    }
  };
}

export function getISTTodayYMD() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

export function toISTDateYMD(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}
