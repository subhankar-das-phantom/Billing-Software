const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const getISTParts = (date: Date = new Date()) => {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-11
    day: shifted.getUTCDate()
  };
};

const istDayStart = (year: number, month: number, day: number): Date =>
  new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);

const istDayEnd = (year: number, month: number, day: number): Date =>
  new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS);

const parseISTDateStr = (raw: string, endOfDay: boolean): Date => {
  const match = String(raw || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const [, y, m, d] = match;
    const t = endOfDay ? '23:59:59.999' : '00:00:00.000';
    const parsed = new Date(`${y}-${m}-${d}T${t}+05:30`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const d = new Date(raw);
  const parts = getISTParts(Number.isNaN(d.getTime()) ? new Date() : d);
  return endOfDay ? istDayEnd(parts.year, parts.month, parts.day) : istDayStart(parts.year, parts.month, parts.day);
};

export const getCurrentISTYear = (date: Date = new Date()): number => getISTParts(date).year;

/**
 * Helper to ensure IST dates are correctly parsed for aggregation
 */
export const getISTDateRanges = () => {
  const now = new Date();
  return { now };
};

export const parseDateFilter = (period?: string, startStr?: string, endStr?: string): { start: Date; end: Date } => {
  const now = new Date();
  const { year, month, day } = getISTParts(now);
  let start = istDayStart(year, month, day);
  let end = istDayEnd(year, month, day);

  if (period && period !== 'custom') {
    switch (period) {
      case 'today':
        start = istDayStart(year, month, day);
        break;
      case 'last7days':
        start = new Date(istDayStart(year, month, day).getTime() - 6 * DAY_MS);
        break;
      case 'last30days':
        start = new Date(istDayStart(year, month, day).getTime() - 29 * DAY_MS);
        break;
      case 'thisMonth':
        start = istDayStart(year, month, 1);
        break;
      case 'lastMonth': {
        // Anchor on day 1 before subtracting month so March 31 never overflows to March 3
        const prevMonthEndMs = istDayStart(year, month, 1).getTime() - 1;
        const prevMonthStart = istDayStart(year, month - 1, 1);
        start = prevMonthStart;
        end = new Date(prevMonthEndMs);
        break;
      }
      case 'last3months':
        start = istDayStart(year, month - 3, Math.min(day, 28));
        break;
      case 'last6months':
        start = istDayStart(year, month - 6, Math.min(day, 28));
        break;
      case 'thisYear':
        start = istDayStart(year, 0, 1);
        break;
      case 'all':
        start = new Date('2000-01-01T00:00:00.000+05:30');
        break;
      default:
        start = new Date(istDayStart(year, month, day).getTime() - 29 * DAY_MS);
    }
  } else if (startStr && endStr) {
    start = parseISTDateStr(startStr, false);
    end = parseISTDateStr(endStr, true);
  } else {
    start = new Date(istDayStart(year, month, day).getTime() - 29 * DAY_MS);
  }

  return { start, end };
};

export const getPreviousPeriod = (start: Date, end: Date): { start: Date; end: Date } => {
  const durationMs = end.getTime() - start.getTime();
  const prevEnd = new Date(start.getTime() - 1); // 1 ms before current start
  const prevStart = new Date(prevEnd.getTime() - durationMs);
  
  return { start: prevStart, end: prevEnd };
};
