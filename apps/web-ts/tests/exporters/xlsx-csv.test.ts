import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, DEFAULT_ORG_DATA, type OrgNode } from '../../src/domain/index.ts';
import {
  CHART_TABLE_HEADERS,
  buildChartCsv,
  buildChartXlsx,
  exportChartToXlsx,
  flattenTreeRows,
  parseChartCsv,
  parseChartXlsx,
} from '../../src/exporters/index.ts';

const customTree: OrgNode = {
  id: 'root',
  title: 'GERENTE & <SGC> "Ñ"',
  style: 'primary',
  type: 'line',
  holder: 'Ana "Pepe"; Pérez',
  positions: 2,
  vacancies: 1,
  children: [
    {
      id: 'staff-1',
      title: 'ASESORÍA\nSTAFF',
      style: 'soft',
      type: 'staff',
      holder: 'Luis, Gómez',
      children: [],
    },
    {
      id: 'area-1',
      title: 'ÁREA OPERACIONES',
      style: 'highlight',
      type: 'line',
      positions: 5,
      vacancies: 2,
      children: [
        {
          id: 'team-1',
          title: 'EQUIPO TÉCNICO',
          style: 'primary',
          type: 'line',
          holder: 'Sofía Ríos',
          positions: 3,
          vacancies: 0,
          children: [],
        },
      ],
    },
  ],
};

const customMeta = {
  ...DEFAULT_META,
  logo: 'Empresa & "Hijos"',
  logoImage: 'data:image/png;base64,AAAA',
  version: '07',
  preparedBy: 'Ana <Navarrete>',
  versions: [
    { ver: '07', desc: 'Cambio; con "comillas" y salto\nlínea', resp: 'Ana', date: '01-12-2026' },
    { ver: '06', desc: 'Versión previa', resp: 'Luis', date: '01-11-2026' },
  ],
};

describe('exporters/chart-table', () => {
  it('aplana el árbol en pre-order con nivel y campos opcionales vacíos', () => {
    const rows = flattenTreeRows(customTree);
    expect(CHART_TABLE_HEADERS).toEqual([
      'id',
      'parent_id',
      'title',
      'type',
      'style',
      'level',
      'holder',
      'positions',
      'vacancies',
    ]);
    expect(rows.map((row) => row.slice(0, 6))).toEqual([
      ['root', '', 'GERENTE & <SGC> "Ñ"', 'line', 'primary', '0'],
      ['staff-1', 'root', 'ASESORÍA\nSTAFF', 'staff', 'soft', '1'],
      ['area-1', 'root', 'ÁREA OPERACIONES', 'line', 'highlight', '1'],
      ['team-1', 'area-1', 'EQUIPO TÉCNICO', 'line', 'primary', '2'],
    ]);
    expect(rows[0]?.slice(6)).toEqual(['Ana "Pepe"; Pérez', '2', '1']);
    expect(rows[1]?.slice(6)).toEqual(['Luis, Gómez', '', '']);
  });
});

describe('exporters/xlsx', () => {
  let anchorClickSpy: ReturnType<typeof vi.spyOn>;
  let clickedLinks: HTMLAnchorElement[];

  beforeEach(() => {
    clickedLinks = [];
    anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clickedLinks.push(this);
      });
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });

  afterEach(() => {
    anchorClickSpy.mockRestore();
  });

  it('genera un XLSX con hojas Cargos, Metadatos_SGC y Control_Cambios y lo reimporta', () => {
    const bytes = buildChartXlsx(customTree, customMeta, {
      companyName: 'Empresa & Cía',
      chartName: 'Organigrama <Matriz>',
    });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0)).toBe('PK');

    const parsed = parseChartXlsx(bytes);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(flattenTreeRows(parsed.orgTree)).toEqual(flattenTreeRows(customTree));
    expect(parsed.docMeta).toMatchObject({
      logo: customMeta.logo,
      logoImage: customMeta.logoImage,
      version: '07',
      preparedBy: customMeta.preparedBy,
      versions: customMeta.versions,
    });
  });

  it('reimporta el organigrama por defecto conservando estructura y estilos', () => {
    const parsed = parseChartXlsx(buildChartXlsx(DEFAULT_ORG_DATA, DEFAULT_META));
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(flattenTreeRows(parsed.orgTree)).toEqual(flattenTreeRows(DEFAULT_ORG_DATA));
    expect(parsed.docMeta?.version).toBe(DEFAULT_META.version);
  });

  it('reconstruye un CSV válido con BOM, separador y comillas escapadas', () => {
    const csv = buildChartCsv(customTree);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(`${CHART_TABLE_HEADERS.join(';')}`);
    expect(csv).toContain('"Ana ""Pepe""; Pérez"');
    const parsed = parseChartCsv(csv);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(flattenTreeRows(parsed.orgTree)).toEqual(flattenTreeRows(customTree));
    expect(parsed.orgTree.type).toBe('line');
  });

  it('autodetecta separador coma y tabulador, y tolera BOM, CRLF y filas vacías', () => {
    const baseRows = flattenTreeRows(customTree);
    const comma = `\uFEFF${[CHART_TABLE_HEADERS, ...baseRows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\r\n')}\r\n\r\n`;
    const parsedComma = parseChartCsv(comma);
    expect(parsedComma?.orgTree.children).toHaveLength(2);

    const tab = [CHART_TABLE_HEADERS, ...baseRows].map((row) => row.join('\t')).join('\n');
    const parsedTab = parseChartCsv(tab);
    expect(parsedTab?.orgTree.title).toBe(customTree.title);

    const headerOnly = parseChartCsv(CHART_TABLE_HEADERS.join(';'));
    expect(headerOnly).toBeNull();
  });

  it('rechaza archivos inválidos, vacíos o demasiado grandes', () => {
    expect(parseChartXlsx(new Uint8Array())).toBeNull();
    expect(parseChartXlsx(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(
      parseChartXlsx(new Uint8Array(10 * 1024 * 1024 + 1)),
    ).toBeNull();
    expect(parseChartCsv('')).toBeNull();
    expect(parseChartCsv('foo;bar\n1;2')).toBeNull();
  });

  it('descarga el archivo .xlsx con el nombre de versión seguro', () => {
    exportChartToXlsx(DEFAULT_ORG_DATA, { ...DEFAULT_META, version: '04/final' });
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(clickedLinks[0]?.download).toBe('organigrama_sgc_v04final.xlsx');
  });
});
