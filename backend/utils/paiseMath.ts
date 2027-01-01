/**
 * Exact BigInt Integer-Paise Financial Arithmetic & IST Financial-Year Utilities
 *
 * Design Contracts (v2.3):
 * - All internal monetary calculations operate strictly in exact BigInt paise (1 rupee = 100 paise).
 * - Explicit numeric boundaries:
 *     MAX_DECIMAL_STRING_LENGTH = 32 (DoS protection before regex / BigInt construction)
 *     MAX_RUPEE_AMOUNT          = 99_999_999_999.99 (13 decimal digits -> 2+ guard digits inside IEEE-754 binary64)
 *     MAX_PAISE_BIGINT          = 9_999_999_999_999n
 *     MAX_QUANTITY              = 1_000_000_000
 * - Signed Rounding Policy: Round Half Away From Zero (HALF_AWAY_FROM_ZERO)
 *     sign * ((absNum * 2n + den) / (den * 2n))
 *   Exact for both even and odd positive denominators with zero floating-point epsilon hacks.
 * - API boundary prefers exact decimal strings; numeric inputs (e.g. MongoDB Number fields)
 *   are validated finite and within MAX_RUPEE_AMOUNT before deterministic fixed-decimal conversion.
 */

export const MAX_DECIMAL_STRING_LENGTH = 32;
export const MAX_RUPEE_AMOUNT = 99_999_999_999.99;
export const MAX_PAISE_BIGINT = 9_999_999_999_999n;
export const MAX_QUANTITY = 1_000_000_000;

const STRICT_DECIMAL_RE = /^[+-]?\d+(?:\.\d+)?$/;

export class FinancialValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FinancialValidationError';
    this.statusCode = statusCode;
  }
}

/**
 * Exact signed BigInt division rounded HALF_AWAY_FROM_ZERO.
 * Works identically for even and odd positive denominators.
 */
export function roundHalfAwayFromZeroDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new FinancialValidationError('Denominator must be a positive integer');
  }
  if (numerator === 0n) return 0n;
  const sign = numerator < 0n ? -1n : 1n;
  const absNum = numerator < 0n ? -numerator : numerator;
  const quotient = (absNum * 2n + denominator) / (denominator * 2n);
  return sign * quotient;
}

/**
 * Parses a strict decimal string (e.g. "1234.56", "-0.005") directly into BigInt paise
 * without passing through IEEE-754 floating point.
 * Rejects scientific/exponent notation, NaN, overly long strings (> 32 chars), and out-of-range values.
 */
export function parseDecimalStringToPaiseBigInt(raw: string): bigint {
  if (typeof raw !== 'string') {
    throw new FinancialValidationError('Monetary decimal value must be a string');
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new FinancialValidationError('Monetary value cannot be empty');
  }
  if (trimmed.length > MAX_DECIMAL_STRING_LENGTH) {
    throw new FinancialValidationError(
      `Monetary string exceeds maximum allowed length of ${MAX_DECIMAL_STRING_LENGTH} characters`
    );
  }
  if (!STRICT_DECIMAL_RE.test(trimmed)) {
    throw new FinancialValidationError(
      `Invalid decimal monetary format: "${trimmed}". Scientific/exponent notation is not permitted.`
    );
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
  let paiseAbs: bigint;

  if (fracPart.length === 0) {
    paiseAbs = intBig * 100n;
  } else if (fracPart.length === 1) {
    paiseAbs = intBig * 100n + BigInt(fracPart) * 10n;
  } else if (fracPart.length === 2) {
    paiseAbs = intBig * 100n + BigInt(fracPart);
  } else {
    // Exact BigInt HALF_AWAY_FROM_ZERO rounding beyond 2 fractional digits
    const scale = 10n ** BigInt(fracPart.length - 2);
    const scaledFrac = BigInt(fracPart);
    const roundedFracPaise = roundHalfAwayFromZeroDiv(scaledFrac, scale);
    paiseAbs = intBig * 100n + roundedFracPaise;
  }

  if (paiseAbs > MAX_PAISE_BIGINT) {
    throw new FinancialValidationError(
      `Monetary value exceeds maximum supported bound of ₹${MAX_RUPEE_AMOUNT.toFixed(2)}`
    );
  }

  return paiseAbs === 0n ? 0n : sign * paiseAbs;
}

/**
 * Parses a decimal string or validated finite JS Number into exact BigInt paise.
 * - Strings are parsed directly without float conversion.
 * - Numbers are validated finite & within MAX_RUPEE_AMOUNT, then deterministically formatted
 *   with toFixed(6) (avoiding scientific notation and float epsilon hacks) into decimal parsing.
 */
export function toPaiseBigInt(value: number | string | bigint): bigint {
  if (typeof value === 'bigint') {
    const abs = value < 0n ? -value : value;
    if (abs > MAX_PAISE_BIGINT) {
      throw new FinancialValidationError(
        `Monetary paise value exceeds maximum supported bound (${MAX_PAISE_BIGINT.toString()})`
      );
    }
    return value;
  }

  if (typeof value === 'string') {
    return parseDecimalStringToPaiseBigInt(value);
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new FinancialValidationError(`Non-finite monetary value: ${String(value)}`);
  }

  if (Math.abs(value) > MAX_RUPEE_AMOUNT) {
    throw new FinancialValidationError(
      `Monetary value (${value}) exceeds maximum supported bound of ₹${MAX_RUPEE_AMOUNT.toFixed(2)}`
    );
  }

  // Deterministic non-exponential conversion. Within MAX_RUPEE_AMOUNT (13 total digits at 2 decimals),
  // IEEE-754 binary64 preserves exact 2-decimal precision with 2+ guard digits.
  return parseDecimalStringToPaiseBigInt(value.toFixed(6));
}

/**
 * Converts BigInt paise into a canonical lossless 2-decimal string (e.g. "99999999999.99", "-0.01").
 */
export function paiseToDecimalString(paise: bigint): string {
  const abs = paise < 0n ? -paise : paise;
  if (abs > MAX_PAISE_BIGINT) {
    throw new FinancialValidationError('Paise value exceeds maximum supported serialization bound');
  }
  const signPrefix = paise < 0n ? '-' : '';
  const rupees = abs / 100n;
  const remPaise = abs % 100n;
  return `${signPrefix}${rupees.toString()}.${remPaise.toString().padStart(2, '0')}`;
}

/**
 * Converts single-voucher/line BigInt paise to a bounded JS Number for existing MongoDB Number fields & API JSON.
 * Validates against MAX_PAISE_BIGINT and Number.MAX_SAFE_INTEGER and normalizes -0 to 0.
 */
export function fromPaiseBigInt(paise: bigint): number {
  const abs = paise < 0n ? -paise : paise;
  if (abs > MAX_PAISE_BIGINT || abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new FinancialValidationError('Paise value exceeds safe numeric boundary');
  }
  const val = Number(paise) / 100;
  return Object.is(val, -0) ? 0 : val;
}

/**
 * Converts multi-voucher aggregate BigInt paise (reports, exports, stats, ledger sums) to JS Number.
 * Enforces Number.MAX_SAFE_INTEGER (~₹90 trillion) so summing multiple valid max-bound vouchers never overflows.
 */
export function fromAggregatePaiseBigInt(paise: bigint): number {
  const abs = paise < 0n ? -paise : paise;
  if (abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new FinancialValidationError('Aggregate paise total exceeds JS safe integer boundary');
  }
  const val = Number(paise) / 100;
  return Object.is(val, -0) ? 0 : val;
}

/**
 * Validates a quantity integer within [minVal, MAX_QUANTITY].
 */
export function assertValidQuantity(qty: unknown, fieldName = 'quantity', minVal = 0): number {
  if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < minVal || qty > MAX_QUANTITY) {
    throw new FinancialValidationError(
      `Invalid ${fieldName}: expected integer between ${minVal} and ${MAX_QUANTITY}, received ${String(qty)}`
    );
  }
  return qty;
}

const AGGREGATE_DECIMAL_SCI_RE = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/;
const MAX_AGGREGATE_DECIMAL_LEN = 64;
const MAX_SCI_EXPONENT = 30;

/**
 * Converts a MongoDB Decimal128 (from $toDecimal aggregations), decimal string, or number
 * losslessly into exact aggregate BigInt paise without single-voucher MAX_PAISE_BIGINT clamping.
 * Safely handles IEEE 754 / BSON Decimal128 scientific notation (e.g. "0E-7", "5.55E-17", "1.25E+12").
 */
export function decimal128ToPaiseBigInt(value: unknown): bigint {
  if (value === null || value === undefined) return 0n;
  const raw =
    typeof value === 'object' && typeof (value as any).toString === 'function'
      ? String((value as any).toString()).trim()
      : typeof value === 'number'
      ? (Number.isFinite(value) ? value.toFixed(6) : '0')
      : String(value).trim();

  if (!raw || raw === '0' || raw === '0.0' || raw === '0.00') return 0n;
  if (raw.length > MAX_AGGREGATE_DECIMAL_LEN) {
    throw new FinancialValidationError(`Aggregate decimal string exceeds max length (${MAX_AGGREGATE_DECIMAL_LEN})`);
  }

  const match = AGGREGATE_DECIMAL_SCI_RE.exec(raw);
  if (!match) {
    throw new FinancialValidationError(`Invalid aggregate decimal value: "${raw}"`);
  }

  const sign: bigint = match[1] === '-' ? -1n : 1n;
  const intDigits = match[2];
  const fracDigits = match[3] || '';
  const exp = match[4] ? Number.parseInt(match[4], 10) : 0;

  if (!Number.isSafeInteger(exp) || Math.abs(exp) > MAX_SCI_EXPONENT) {
    throw new FinancialValidationError(`Aggregate decimal exponent out of bounds: "${raw}"`);
  }

  // Value = digits * 10^(exp - fracDigits.length); paise = value * 100 = digits * 10^(exp - fracDigits.length + 2)
  const combinedDigits = (intDigits + fracDigits).replace(/^0+/, '');
  if (!combinedDigits) return 0n;

  const digitsBig = BigInt(combinedDigits);
  const paiseShift = exp - fracDigits.length + 2;

  let paiseAbs: bigint;
  if (paiseShift >= 0) {
    paiseAbs = digitsBig * (10n ** BigInt(paiseShift));
  } else {
    const scale = 10n ** BigInt(-paiseShift);
    paiseAbs = roundHalfAwayFromZeroDiv(digitsBig, scale);
  }

  return paiseAbs === 0n ? 0n : sign * paiseAbs;
}

/**
 * Parses a percentage (e.g. discount % 0..100) into exact BigInt micro-percent (10^6 scale = 1.000000%).
 * Rounds half-away-from-zero past 6 decimal places (never silently truncates).
 */
export function percentToMicroBigInt(value: number | string): bigint {
  const str = typeof value === 'string'
    ? value.trim()
    : (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(8) : '');
  if (!str || str.length > MAX_DECIMAL_STRING_LENGTH || !STRICT_DECIMAL_RE.test(str)) {
    throw new FinancialValidationError(`Invalid percentage value: ${String(value)}`);
  }
  const dotIdx = str.indexOf('.');
  const intPart = dotIdx === -1 ? str : str.slice(0, dotIdx);
  const fracPart = dotIdx === -1 ? '' : str.slice(dotIdx + 1);
  let fracMicro: bigint;
  if (fracPart.length <= 6) {
    fracMicro = BigInt((fracPart + '000000').slice(0, 6));
  } else {
    const scale = 10n ** BigInt(fracPart.length - 6);
    fracMicro = roundHalfAwayFromZeroDiv(BigInt(fracPart), scale);
  }
  const micro = BigInt(intPart) * 1_000_000n + fracMicro;
  if (micro < 0n || micro > 100_000_000n) {
    throw new FinancialValidationError(`Percentage must be between 0 and 100, received ${str}`);
  }
  return micro;
}

/**
 * Shared IST day/month start/end boundaries anchored strictly to Asia/Kolkata (+05:30).
 */
export function getISTBoundaries(now: Date = new Date()) {
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const todayStartMs = Date.UTC(y, m, d) - IST_OFFSET_MS;
  return {
    todayStart: new Date(todayStartMs),
    tomorrowStart: new Date(todayStartMs + DAY_MS),
    monthStart: new Date(Date.UTC(y, m, 1) - IST_OFFSET_MS),
    nextMonthStart: new Date(Date.UTC(y, m + 1, 1) - IST_OFFSET_MS)
  };
}

/**
 * Exact cumulative BigInt proration:
 * Returns originalPaise verbatim when cumulativeQty === totalQty.
 */
export function proratePaiseBigInt(
  originalPaise: bigint,
  cumulativeQty: bigint,
  totalQty: bigint
): bigint {
  if (totalQty <= 0n) {
    throw new FinancialValidationError('Original total quantity must be a positive integer');
  }
  if (cumulativeQty < 0n || cumulativeQty > totalQty) {
    throw new FinancialValidationError('Cumulative quantity out of valid range [0, totalQty]');
  }
  if (cumulativeQty === 0n) return 0n;
  if (cumulativeQty === totalQty) return originalPaise;
  return roundHalfAwayFromZeroDiv(originalPaise * cumulativeQty, totalQty);
}

export interface PurchaseLineFinancialInput {
  quantity: number;
  purchaseRate: number | string;
  discount?: number | string;
  taxableAmount: number | string;
  gstAmount: number | string;
  cgstAmount: number | string;
  sgstAmount: number | string;
  igstAmount: number | string;
  total: number | string;
}

export interface ReconciledPurchaseLinePaise {
  totalQty: bigint;
  subtotalPaise: bigint;
  discountPaise: bigint;
  taxablePaise: bigint;
  gstPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  totalPaise: bigint;
}

/**
 * Fail-closed verification of ALL 3 purchase-line accounting invariants prior to return allocation:
 *  1. origSubtotalPaise - origDiscountPaise === origTaxablePaise
 *  2. origCgstPaise + origSgstPaise + origIgstPaise === origGstPaise
 *  3. origTaxablePaise + origGstPaise === origTotalPaise
 * Throws 409 Conflict if any persisted purchase line violates reconciliation.
 */
export function assertOriginalPurchaseLineReconciles(
  line: PurchaseLineFinancialInput
): ReconciledPurchaseLinePaise {
  const qtyNum = assertValidQuantity(line.quantity, 'purchase line quantity', 1);
  const totalQty = BigInt(qtyNum);

  const ratePaise = toPaiseBigInt(line.purchaseRate);
  if (ratePaise < 0n) {
    throw new FinancialValidationError('Purchase rate cannot be negative', 409);
  }
  const subtotalPaise = ratePaise * totalQty;
  if (subtotalPaise > MAX_PAISE_BIGINT) {
    throw new FinancialValidationError('Purchase line subtotal exceeds maximum monetary bound', 409);
  }

  const discountMicro = percentToMicroBigInt(line.discount ?? 0);
  // discountAmount = round((subtotal * discount) / 100)
  // subtotal (paise) * discountMicro (10^-6 %) / 100_000_000n (100 * 10^6)
  const expectedDiscountPaise = roundHalfAwayFromZeroDiv(subtotalPaise * discountMicro, 100_000_000n);
  const taxablePaise = toPaiseBigInt(line.taxableAmount);
  const gstPaise = toPaiseBigInt(line.gstAmount);
  const cgstPaise = toPaiseBigInt(line.cgstAmount);
  const sgstPaise = toPaiseBigInt(line.sgstAmount);
  const igstPaise = toPaiseBigInt(line.igstAmount);
  const totalPaise = toPaiseBigInt(line.total);

  if (
    taxablePaise < 0n ||
    gstPaise < 0n ||
    cgstPaise < 0n ||
    sgstPaise < 0n ||
    igstPaise < 0n ||
    totalPaise < 0n
  ) {
    throw new FinancialValidationError('Original purchase line contains negative monetary components', 409);
  }

  // Identity 1: subtotal - discount === taxable
  const expectedTaxable = subtotalPaise > expectedDiscountPaise ? subtotalPaise - expectedDiscountPaise : 0n;
  if (expectedTaxable !== taxablePaise) {
    throw new FinancialValidationError(
      `Original purchase line integrity mismatch: subtotal (${paiseToDecimalString(subtotalPaise)}) - discount (${paiseToDecimalString(expectedDiscountPaise)}) !== taxable (${paiseToDecimalString(taxablePaise)})`,
      409
    );
  }

  // Identity 2: cgst + sgst + igst === gst
  if (cgstPaise + sgstPaise + igstPaise !== gstPaise) {
    throw new FinancialValidationError(
      `Original purchase line integrity mismatch: CGST + SGST + IGST !== GST (${paiseToDecimalString(gstPaise)})`,
      409
    );
  }

  // Identity 3: taxable + gst === total
  if (taxablePaise + gstPaise !== totalPaise) {
    throw new FinancialValidationError(
      `Original purchase line integrity mismatch: taxable (${paiseToDecimalString(taxablePaise)}) + GST (${paiseToDecimalString(gstPaise)}) !== total (${paiseToDecimalString(totalPaise)})`,
      409
    );
  }

  return {
    totalQty,
    subtotalPaise,
    discountPaise: expectedDiscountPaise,
    taxablePaise,
    gstPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise
  };
}

export interface CumulativeReturnedPaise {
  paidQty: bigint;
  subtotalPaise: bigint;
  discountPaise: bigint;
  taxablePaise: bigint;
  gstPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  totalPaise: bigint;
}

export function zeroCumulativeReturnedPaise(): CumulativeReturnedPaise {
  return {
    paidQty: 0n,
    subtotalPaise: 0n,
    discountPaise: 0n,
    taxablePaise: 0n,
    gstPaise: 0n,
    cgstPaise: 0n,
    sgstPaise: 0n,
    igstPaise: 0n,
    totalPaise: 0n
  };
}

export interface AllocatedReturnLineResult {
  paise: {
    subtotalPaise: bigint;
    discountPaise: bigint;
    taxablePaise: bigint;
    gstPaise: bigint;
    cgstPaise: bigint;
    sgstPaise: bigint;
    igstPaise: bigint;
    totalPaise: bigint;
  };
  rupees: {
    subtotalAmount: number;
    discountAmount: number;
    taxableAmount: number;
    gstAmount: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    totalAmount: number;
  };
}

/**
 * Cumulative residual BigInt paise allocator (strictly on paid quantityReturned).
 * - When returnPaidQty === 0 (e.g., free-only return), returns exact 0n / 0 for ALL monetary fields.
 * - Guarantees per-voucher identity (total === taxable + gst, subtotal - discount === taxable, cgst + sgst + igst === gst)
 *   AND exact 0n paise cumulative reconciliation when cumulative paid returns reach orig.quantity.
 */
export function allocateLineReturnPaise(params: {
  originalLine: PurchaseLineFinancialInput;
  prevReturned: CumulativeReturnedPaise;
  returnPaidQty: number;
  isIGST: boolean;
}): AllocatedReturnLineResult {
  const paidQtyNum = assertValidQuantity(params.returnPaidQty, 'quantityReturned', 0);

  // Always verify original line reconciles (fail closed even on free-only returns)
  const orig = assertOriginalPurchaseLineReconciles(params.originalLine);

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

  const returnPaidBig = BigInt(paidQtyNum);
  const cumPaidQty = params.prevReturned.paidQty + returnPaidBig;
  if (cumPaidQty > orig.totalQty) {
    throw new FinancialValidationError(
      `Return paid quantity (${paidQtyNum}) exceeds remaining returnable paid quantity (${(orig.totalQty - params.prevReturned.paidQty).toString()})`
    );
  }

  const targetSubtotal = proratePaiseBigInt(orig.subtotalPaise, cumPaidQty, orig.totalQty);
  const targetTaxable = proratePaiseBigInt(orig.taxablePaise, cumPaidQty, orig.totalQty);
  const targetGst = proratePaiseBigInt(orig.gstPaise, cumPaidQty, orig.totalQty);

  const subtotalPaise = targetSubtotal - params.prevReturned.subtotalPaise;
  const taxablePaise = targetTaxable - params.prevReturned.taxablePaise;
  const discountPaise = subtotalPaise - taxablePaise;
  const gstPaise = targetGst - params.prevReturned.gstPaise;

  let cgstPaise = 0n;
  let sgstPaise = 0n;
  let igstPaise = 0n;

  if (params.isIGST || orig.igstPaise > 0n) {
    igstPaise = gstPaise;
  } else {
    const targetCgst = proratePaiseBigInt(orig.cgstPaise, cumPaidQty, orig.totalQty);
    cgstPaise = targetCgst - params.prevReturned.cgstPaise;
    sgstPaise = gstPaise - cgstPaise;
  }

  const totalPaise = taxablePaise + gstPaise;

  if (
    subtotalPaise < 0n ||
    discountPaise < 0n ||
    taxablePaise < 0n ||
    gstPaise < 0n ||
    cgstPaise < 0n ||
    sgstPaise < 0n ||
    igstPaise < 0n ||
    totalPaise < 0n
  ) {
    throw new FinancialValidationError(
      'Cumulative return allocation integrity error: negative residual component detected',
      409
    );
  }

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

// ============================================================================
// IST (Asia/Kolkata) DATE & INDIAN FINANCIAL YEAR UTILITIES
// ============================================================================

const istDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/**
 * Returns canonical YYYY-MM-DD calendar date in IST (Asia/Kolkata).
 */
export function getISTDateKey(date: Date = new Date()): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new FinancialValidationError('Invalid date');
  }
  return istDateKeyFormatter.format(date);
}

/**
 * Computes Indian Financial Year string (Apr 1 - Mar 31) in IST (Asia/Kolkata).
 * Examples:
 *  - 2026-03-31 23:59:59 IST -> "2025-26"
 *  - 2026-04-01 00:00:01 IST -> "2026-27"
 */
export function getIndianFinancialYear(date: Date = new Date()): string {
  const ymd = getISTDateKey(date);
  const [yearStr, monthStr] = ymd.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
}

/**
 * Parses a date-only string ("YYYY-MM-DD") strictly in IST (+05:30),
 * or an ISO timestamp string / Date object into a concrete Date.
 */
export function parseISTDateBoundary(dateInput: unknown, endOfDay = false): Date | null {
  if (dateInput === null || dateInput === undefined || dateInput === '') return null;
  if (dateInput instanceof Date) {
    return Number.isNaN(dateInput.getTime()) ? null : dateInput;
  }
  const raw = String(dateInput).trim();
  if (!raw) return null;

  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    const yNum = Number(year);
    const mNum = Number(month);
    const dNum = Number(day);
    // Validate calendar existence (e.g. reject 2026-02-30)
    const utcCheck = new Date(Date.UTC(yNum, mNum - 1, dNum));
    if (
      utcCheck.getUTCFullYear() !== yNum ||
      utcCheck.getUTCMonth() !== mNum - 1 ||
      utcCheck.getUTCDate() !== dNum
    ) {
      return null;
    }
    const timePart = endOfDay ? '23:59:59.999' : '00:00:00.000';
    const parsed = new Date(`${year}-${month}-${day}T${timePart}+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
