import { ExportDefinition } from './types';
import { formatValue } from './helpers';

/**
 * Builds a clean UTF-8 BOM CSV string from an ExportDefinition.
 * Formats values, neutralizes formula-injection prefixes on text cells, and escapes quotes.
 */
const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
const NUMERIC_FORMATS = new Set(['number', 'currency', 'integer']);

export const buildCSV = <T = any>(definition: ExportDefinition<T>): string => {
  const headers = definition.columns.map(col => col.header);

  const escapeCell = (val: unknown, isNumeric = false): string => {
    if (val === null || val === undefined) return '""';
    let str = String(val);
    if (!isNumeric && FORMULA_TRIGGER_RE.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const rows = definition.dataRows.map(row => {
    return definition.columns.map(col => {
      const rawValue = row[col.key as keyof T];
      const isNumeric = Boolean(
        col.format && NUMERIC_FORMATS.has(col.format) &&
        typeof rawValue === 'number' && Number.isFinite(rawValue)
      );
      let formatted: string;
      if (col.format === 'number' && isNumeric) {
        formatted = Number.isInteger(rawValue) ? String(rawValue) : (rawValue as number).toFixed(2);
      } else {
        formatted = col.format ? formatValue(rawValue, col.format) : formatValue(rawValue);
      }
      return escapeCell(formatted, isNumeric);
    });
  });

  const csvLines = [
    headers.map(h => escapeCell(h, false)).join(','),
    ...rows.map(row => row.join(','))
  ];

  return `\uFEFF${csvLines.join('\r\n')}`;
};
