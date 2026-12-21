import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { DocumentMeta, OrgNode } from '../domain/index.ts';
import { normalizeMeta } from '../domain/index.ts';
import {
  CHART_TABLE_HEADERS,
  chartFromTableRows,
  flattenTreeRows,
} from './chart-table.ts';
import { getSafeVersionTag, triggerBlobDownload } from './download.ts';

const MAX_EXCEL_BYTES = 10 * 1024 * 1024;
const MAX_XLSX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_XLSX_ENTRIES = 2000;
const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export interface XlsxBuildContext {
  readonly companyName?: string;
  readonly chartName?: string;
}

export interface ParsedChartTable {
  readonly orgTree: OrgNode;
  readonly docMeta?: DocumentMeta;
}

type CellValue = string | number | null | undefined;

function cleanXmlText(value: string): string {
  // Elimina caracteres de control no permitidos en XML 1.0.
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
      result += value.charAt(i);
    }
  }
  return result;
}

function escapeXml(value: string): string {
  return cleanXmlText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index: number): string {
  let current = index + 1;
  let name = '';
  while (current > 0) {
    const remainder = (current - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    current = Math.floor((current - 1) / 26);
  }
  return name;
}

function columnIndexFromRef(ref: string): number {
  const letters = /^([A-Z]+)/i.exec(ref)?.[1]?.toUpperCase() ?? '';
  let index = 0;
  for (const char of letters) {
    index = index * 26 + (char.charCodeAt(0) - 64);
  }
  return Math.max(0, index - 1);
}

function buildWorksheetXml(rows: readonly (readonly CellValue[])[]): string {
  const rowXml = rows
    .map((cells, rowIndex) => {
      const cellXml = cells
        .map((value, colIndex) => {
          if (value === null || value === undefined || value === '') return '';
          const ref = `${columnName(colIndex)}${rowIndex + 1}`;
          if (typeof value === 'number' && Number.isFinite(value)) {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
        })
        .join('');
      if (!cellXml) return '';
      return `<row r="${rowIndex + 1}">${cellXml}</row>`;
    })
    .join('');
  return `${XML_HEADER}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`;
}

function numericOrBlank(value: string): CellValue {
  if (value === '') return '';
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

function buildCargosRows(orgTree: OrgNode): CellValue[][] {
  const rows: CellValue[][] = [[...CHART_TABLE_HEADERS]];
  flattenTreeRows(orgTree).forEach((row) => {
    rows.push([
      row[0] ?? '',
      row[1] ?? '',
      row[2] ?? '',
      row[3] ?? '',
      row[4] ?? '',
      numericOrBlank(row[5] ?? ''),
      row[6] ?? '',
      numericOrBlank(row[7] ?? ''),
      numericOrBlank(row[8] ?? ''),
    ]);
  });
  return rows;
}

function buildMetadataRows(docMeta: DocumentMeta, context: XlsxBuildContext): CellValue[][] {
  const rows: CellValue[][] = [['campo', 'valor']];
  const pairs: [string, string][] = [
    ['company_name', context.companyName ?? ''],
    ['chart_name', context.chartName ?? ''],
    ['logo', docMeta.logo],
    ['version', docMeta.version],
    ['date', docMeta.date],
    ['preparedBy', docMeta.preparedBy],
    ['preparedRole', docMeta.preparedRole],
    ['reviewedBy', docMeta.reviewedBy],
    ['reviewedRole', docMeta.reviewedRole],
    ['approvedBy', docMeta.approvedBy],
    ['approvedRole', docMeta.approvedRole],
  ];
  if (docMeta.logoImage) pairs.push(['logoImage', docMeta.logoImage]);
  for (const [key, value] of pairs) rows.push([key, value]);
  return rows;
}

function buildVersionRows(docMeta: DocumentMeta): CellValue[][] {
  const rows: CellValue[][] = [['ver', 'desc', 'resp', 'date']];
  for (const version of docMeta.versions) {
    rows.push([version.ver, version.desc, version.resp, version.date]);
  }
  return rows;
}

/**
 * Genera un libro XLSX (OOXML) mínimo con las hojas Cargos, Metadatos_SGC y
 * Control_Cambios, compatible con el exportador de la app Python.
 */
export function buildChartXlsx(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  context: XlsxBuildContext = {},
): Uint8Array {
  const contentTypes = `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rootRels = `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `${XML_HEADER}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cargos" sheetId="1" r:id="rId1"/><sheet name="Metadatos_SGC" sheetId="2" r:id="rId2"/><sheet name="Control_Cambios" sheetId="3" r:id="rId3"/></sheets></workbook>`;
  const workbookRels = `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `${XML_HEADER}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rootRels),
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRels),
    'xl/styles.xml': strToU8(styles),
    'xl/worksheets/sheet1.xml': strToU8(buildWorksheetXml(buildCargosRows(orgTree))),
    'xl/worksheets/sheet2.xml': strToU8(buildWorksheetXml(buildMetadataRows(docMeta, context))),
    'xl/worksheets/sheet3.xml': strToU8(buildWorksheetXml(buildVersionRows(docMeta))),
  });
}

function parseXml(text: string): Document | null {
  try {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagNameNS('*', 'parsererror').length > 0) return null;
    if (doc.getElementsByTagName('parsererror').length > 0) return null;
    return doc;
  } catch {
    return null;
  }
}

function elements(doc: Document | Element, localName: string): Element[] {
  return Array.from(doc.getElementsByTagNameNS('*', localName));
}

function attrByLocalName(el: Element, localName: string): string {
  for (const attr of Array.from(el.attributes)) {
    if (attr.localName === localName || attr.name === localName) return attr.value;
  }
  return '';
}

function parseCellValue(cellEl: Element, sharedStrings: readonly string[]): string {
  const type = cellEl.getAttribute('t') ?? '';
  if (type === 'inlineStr') {
    return elements(cellEl, 't')
      .map((node) => node.textContent ?? '')
      .join('');
  }
  const value = elements(cellEl, 'v')[0]?.textContent ?? '';
  if (type === 's') return sharedStrings[Number(value)] ?? '';
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE';
  if (type === 'e') return '';
  return value;
}

function parseSheetRows(xml: string, sharedStrings: readonly string[]): string[][] | null {
  const doc = parseXml(xml);
  if (!doc) return null;
  const rows: string[][] = [];
  for (const rowEl of elements(doc, 'row')) {
    const rowValues: string[] = [];
    let maxCol = -1;
    for (const cellEl of elements(rowEl, 'c')) {
      const ref = cellEl.getAttribute('r') ?? '';
      const colIndex = ref ? columnIndexFromRef(ref) : maxCol + 1;
      rowValues[colIndex] = parseCellValue(cellEl, sharedStrings);
      if (colIndex > maxCol) maxCol = colIndex;
    }
    rows.push(Array.from({ length: maxCol + 1 }, (_, index) => rowValues[index] ?? ''));
  }
  return rows;
}

function readZipText(files: Record<string, Uint8Array>, name: string): string | null {
  const bytes = files[name];
  return bytes ? strFromU8(bytes) : null;
}

function parseXmlEntry(files: Record<string, Uint8Array>, name: string): Document | null {
  const text = readZipText(files, name);
  return text ? parseXml(text) : null;
}

function normalizeTargetPath(target: string): string {
  const path = target.replace(/\\/g, '/');
  if (path.startsWith('/')) return path.slice(1);
  if (path.startsWith('xl/')) return path;
  return `xl/${path}`;
}

function readRelationshipTargets(files: Record<string, Uint8Array>): Map<string, string> {
  const targets = new Map<string, string>();
  const relsDoc = parseXmlEntry(files, 'xl/_rels/workbook.xml.rels');
  if (!relsDoc) return targets;
  for (const rel of elements(relsDoc, 'Relationship')) {
    const id = rel.getAttribute('Id') ?? '';
    const target = rel.getAttribute('Target') ?? '';
    if (id && target) targets.set(id, target);
  }
  return targets;
}

function resolveSheetPaths(files: Record<string, Uint8Array>): Map<string, string> {
  const paths = new Map<string, string>();
  const targets = readRelationshipTargets(files);
  const workbookDoc = parseXmlEntry(files, 'xl/workbook.xml');
  if (!workbookDoc) return paths;
  for (const sheet of elements(workbookDoc, 'sheet')) {
    const name = sheet.getAttribute('name') ?? '';
    const target = targets.get(attrByLocalName(sheet, 'id'));
    if (!name || !target) continue;
    paths.set(name.trim().toLowerCase(), normalizeTargetPath(target));
  }
  return paths;
}

function readSharedStrings(files: Record<string, Uint8Array>): string[] {
  const doc = parseXmlEntry(files, 'xl/sharedStrings.xml');
  if (!doc) return [];
  return elements(doc, 'si').map((item) =>
    elements(item, 't')
      .map((node) => node.textContent ?? '')
      .join(''),
  );
}

interface ZipContents {
  files: Record<string, Uint8Array>;
  entries: [string, Uint8Array][];
}

function extractZipContents(bytes: Uint8Array): ZipContents | null {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_EXCEL_BYTES) return null;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    return null;
  }
  const entries = Object.entries(files);
  if (entries.length > MAX_XLSX_ENTRIES) return null;
  let totalBytes = 0;
  for (const [, content] of entries) {
    totalBytes += content.byteLength;
    if (totalBytes > MAX_XLSX_UNCOMPRESSED_BYTES) return null;
  }
  return { files, entries };
}

function parseMetaRecord(xml: string | null, sharedStrings: readonly string[]): Record<string, string> {
  const record: Record<string, string> = {};
  if (!xml) return record;
  for (const row of parseSheetRows(xml, sharedStrings)?.slice(1) ?? []) {
    const key = (row[0] ?? '').trim();
    if (key) record[key] = row[1] ?? '';
  }
  return record;
}

function parseVersionEntries(
  xml: string | null,
  sharedStrings: readonly string[],
): { ver: string; desc: string; resp: string; date: string }[] {
  if (!xml) return [];
  const versions: { ver: string; desc: string; resp: string; date: string }[] = [];
  for (const row of parseSheetRows(xml, sharedStrings)?.slice(1) ?? []) {
    if (!row.some((cell) => cell.trim() !== '')) continue;
    versions.push({
      ver: row[0] ?? '',
      desc: row[1] ?? '',
      resp: row[2] ?? '',
      date: row[3] ?? '',
    });
  }
  return versions;
}

/**
 * Lee un XLSX con la hoja Cargos (y opcionalmente Metadatos_SGC / Control_Cambios).
 * Devuelve `null` si el archivo no es un XLSX válido o no contiene un organigrama.
 */
export function parseChartXlsx(data: ArrayBuffer | Uint8Array): ParsedChartTable | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const zip = extractZipContents(bytes);
  if (!zip) return null;
  const { files } = zip;
  const sheetPaths = resolveSheetPaths(files);
  const sharedStrings = readSharedStrings(files);

  const cargosXml = readZipText(files, sheetPaths.get('cargos') ?? 'xl/worksheets/sheet1.xml');
  if (!cargosXml) return null;
  const cargosRows = parseSheetRows(cargosXml, sharedStrings);
  if (!cargosRows) return null;
  const orgTree = chartFromTableRows(cargosRows);
  if (!orgTree) return null;

  const metaXml = readZipText(files, sheetPaths.get('metadatos_sgc') ?? 'xl/worksheets/sheet2.xml');
  const versionsXml = readZipText(
    files,
    sheetPaths.get('control_cambios') ?? 'xl/worksheets/sheet3.xml',
  );
  const metaRecord = parseMetaRecord(metaXml, sharedStrings);
  const versions = parseVersionEntries(versionsXml, sharedStrings);
  const hasMeta = Object.keys(metaRecord).length > 0 || versions.length > 0;
  if (!hasMeta) return { orgTree };
  return {
    orgTree,
    docMeta: normalizeMeta({ ...metaRecord, ...(versions.length > 0 ? { versions } : {}) }),
  };
}

/** Descarga el organigrama actual en un archivo Excel .xlsx. */
export function exportChartToXlsx(
  orgTree: OrgNode,
  docMeta: DocumentMeta,
  context: XlsxBuildContext = {},
): void {
  const bytes = buildChartXlsx(orgTree, docMeta, context);
  const blob = new Blob([bytes.slice().buffer], { type: XLSX_MIME_TYPE });
  triggerBlobDownload(
    blob,
    `organigrama_sgc_v${getSafeVersionTag(docMeta.version)}.xlsx`,
  );
}
