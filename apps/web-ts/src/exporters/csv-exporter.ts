import type { OrgNode } from '../domain/index.ts';
import { CHART_TABLE_HEADERS, chartFromTableRows, flattenTreeRows } from './chart-table.ts';

const UTF8_BOM = '\uFEFF';
const DELIMITERS = [';', ',', '\t'] as const;

function escapeCsvCell(value: string, delimiter: string): string {
  if (value.includes(delimiter) || /["\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Genera CSV con BOM UTF-8 y separador `;` (columnas de la hoja Cargos).
 */
export function buildChartCsv(orgTree: OrgNode): string {
  const delimiter = ';';
  const rows: string[][] = [[...CHART_TABLE_HEADERS], ...flattenTreeRows(orgTree)];
  return `${UTF8_BOM}${rows
    .map((row) => row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter))
    .join('\r\n')}\r\n`;
}

function countDelimiterOutsideQuotes(text: string, delimiter: string): number {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (char === '"') {
      if (inQuotes && text.charAt(i + 1) === '"') i++;
      else inQuotes = !inQuotes;
      continue;
    }
    if (char === '\n' || char === '\r') break;
    if (!inQuotes && char === delimiter) count++;
  }
  return count;
}

function detectDelimiter(text: string): string {
  let best = ',';
  let bestCount = 0;
  for (const delimiter of DELIMITERS) {
    const count = countDelimiterOutsideQuotes(text, delimiter);
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

interface CsvState {
  rows: string[][];
  row: string[];
  field: string;
  inQuotes: boolean;
}

function pushField(state: CsvState): void {
  state.row.push(state.field);
  state.field = '';
}

function pushRow(state: CsvState): void {
  pushField(state);
  state.rows.push(state.row);
  state.row = [];
}

function consumeQuotedChar(state: CsvState, text: string, index: number): number {
  const char = text.charAt(index);
  if (char !== '"') {
    state.field += char;
    return 0;
  }
  if (text.charAt(index + 1) === '"') {
    state.field += '"';
    return 1;
  }
  state.inQuotes = false;
  return 0;
}

function consumeUnquotedChar(
  state: CsvState,
  char: string,
  nextChar: string,
  delimiter: string,
): boolean {
  if (char === '"' && state.field === '') {
    state.inQuotes = true;
    return false;
  }
  if (char === delimiter) {
    pushField(state);
    return false;
  }
  if (char === '\n' || char === '\r') {
    pushRow(state);
    return char === '\r' && nextChar === '\n';
  }
  state.field += char;
  return false;
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const state: CsvState = { rows: [], row: [], field: '', inQuotes: false };
  for (let i = 0; i < text.length; i++) {
    if (state.inQuotes) {
      i += consumeQuotedChar(state, text, i);
      continue;
    }
    const skipNext = consumeUnquotedChar(
      state,
      text.charAt(i),
      text.charAt(i + 1),
      delimiter,
    );
    if (skipNext) i++;
  }
  if (state.field !== '' || state.row.length > 0) pushRow(state);
  return state.rows.filter((current) => current.some((cell) => cell.trim() !== ''));
}

/**
 * Interpreta un CSV de Cargos (autodetecta `;`, `,` o tabulador).
 */
export function parseChartCsv(text: string): { orgTree: OrgNode } | null {
  const normalized = text.startsWith(UTF8_BOM) ? text.slice(1) : text;
  if (!normalized.trim()) return null;
  const delimiter = detectDelimiter(normalized);
  const rows = parseCsvRows(normalized, delimiter);
  const orgTree = chartFromTableRows(rows);
  return orgTree ? { orgTree } : null;
}
