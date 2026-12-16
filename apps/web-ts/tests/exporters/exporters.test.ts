import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import { DEFAULT_META, DEFAULT_ORG_DATA, type OrgNode } from '../../src/domain/index.ts';
import { paginateTree } from '../../src/layout/index.ts';
import {
  buildChartPdf,
  exportChartToPdf,
  exportChartToPng,
  exportChartToSvg,
  getSafeVersionTag,
} from '../../src/exporters/index.ts';

const latin1 = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

describe('exporters', () => {
  let anchorClickSpy: ReturnType<typeof vi.spyOn>;
  let clickedLinks: HTMLAnchorElement[];

  beforeEach(() => {
    clickedLinks = [];
    anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clickedLinks.push(this);
      });
  });

  afterEach(() => {
    anchorClickSpy.mockRestore();
  });

  it('sanitiza etiquetas de versión', () => {
    expect(getSafeVersionTag('04/final *')).toBe('04final');
    expect(getSafeVersionTag('')).toBe('01');
    expect(getSafeVersionTag('***')).toBe('01');
  });

  it('exporta SVG autónomo sin anillo de selección', () => {
    const createMock = vi.fn(() => 'blob:mock');
    const revokeMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createMock, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeMock, configurable: true });

    const svg = exportChartToSvg(DEFAULT_ORG_DATA, DEFAULT_META);
    expect(svg).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(svg).not.toContain('selection-ring');
    expect(createMock).toHaveBeenCalledOnce();
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(clickedLinks[0]?.download).toBe('organigrama_sgc_v04.svg');
  });

  it('genera un PDF real sin abrir el diálogo de impresión', () => {
    const createMock = vi.fn(() => 'blob:mock');
    Object.defineProperty(URL, 'createObjectURL', { value: createMock, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    const bytes = buildChartPdf(DEFAULT_ORG_DATA, DEFAULT_META);
    const content = latin1(bytes);
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content).toContain('%%EOF');
    expect(content).toContain('/Type /Page');
    expect(content).toContain('/Type /Pages /Kids [5 0 R] /Count 1');
    expect(content).toContain('(Página 1 de 1) Tj');
    expect(content).not.toContain('Continúa en página');

    exportChartToPdf(DEFAULT_ORG_DATA, DEFAULT_META);
    expect(createMock).toHaveBeenCalledOnce();
    expect(printSpy).not.toHaveBeenCalled();
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(clickedLinks[0]?.download).toBe('organigrama_sgc_v04.pdf');
    printSpy.mockRestore();
  });

  it('genera PDF con nombre personalizado, tema inválido, logo vacío y cargos solo staff', () => {
    const createMock = vi.fn(() => 'blob:mock');
    Object.defineProperty(URL, 'createObjectURL', { value: createMock, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });

    const staffOnlyTree = {
      id: 'root',
      title: 'GERENTE (PRINCIPAL) \\ "SGC" – “prueba”…',
      style: 'primary' as const,
      type: 'line' as const,
      children: [
        { id: 'staff-1', title: 'ASESOR STAFF', style: 'soft' as const, type: 'staff' as const, children: [] },
        {
          id: 'staff-2',
          title: 'ASESOR STAFF DOS',
          style: 'highlight' as const,
          type: 'staff' as const,
          children: [],
        },
      ],
    };

    const bytes = buildChartPdf(
      staffOnlyTree,
      { ...DEFAULT_META, logo: '', version: '05' },
      { primaryColor: 'color-invalido', highlightColor: '#112233', softColor: '#445566' },
    );
    const content = latin1(bytes);
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content).toContain('%%EOF');
    expect(content).toContain('\\(PRINCIPAL\\)');
    expect(content).toContain('\\\\');
    expect(content).toContain('"SGC"');
    expect(content).toContain('"SGC" - "PRUEBA".');
    expect(content).toContain('(SGC) Tj');
    expect(content).toContain('0.850 0.900 0.960 rg');
    expect(content).toContain('0.067 0.133 0.200 rg');
    expect(content).toContain('0.267 0.333 0.400 rg');
    expect(content).toContain('/Length');

    exportChartToPdf(staffOnlyTree, DEFAULT_META, undefined, 'informe_especial.pdf');
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(clickedLinks[0]?.download).toBe('informe_especial.pdf');
  });

  it('genera un PDF multipágina con numeración y pie de continuación para árboles grandes', () => {
    const largeTree = goldenTrees.largeTree41 as OrgNode;
    const expectedPages = paginateTree(largeTree).length;
    expect(expectedPages).toBeGreaterThanOrEqual(2);

    const content = latin1(buildChartPdf(largeTree, DEFAULT_META));
    expect(content.startsWith('%PDF-1.4')).toBe(true);
    expect(content).toContain(`/Type /Pages /Kids [`);
    expect(content).toContain(`/Count ${expectedPages}`);
    expect(content.match(/\/Type \/Page\b/g)).toHaveLength(expectedPages);
    expect(content.match(/\nstream\n/g)).toHaveLength(expectedPages);
    expect(content).toContain(`(Página 1 de ${expectedPages}) Tj`);
    expect(content).toContain(`(Página ${expectedPages} de ${expectedPages}) Tj`);
    expect(content).toContain('Continúa en página');
    expect(content).toContain(`(Continúa en página ${expectedPages}) Tj`);
    expect(content).not.toContain(`(Continúa en página ${expectedPages + 1}) Tj`);
    // El encabezado SGC se repite en cada página.
    expect(content.match(/\(ORGANIGRAMA SGC\) Tj/g)).toHaveLength(expectedPages);
  });

  it('renderiza PNG vía Canvas cuando Image carga correctamente', async () => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });

    const mockCtx = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    };
    const origGetCtx = HTMLCanvasElement.prototype.getContext.bind(HTMLCanvasElement.prototype);
    const origToBlob = HTMLCanvasElement.prototype.toBlob.bind(HTMLCanvasElement.prototype);
    HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    });

    class MockImage {
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public set src(_val: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', MockImage);

    const ok = await exportChartToPng(DEFAULT_ORG_DATA, DEFAULT_META);
    expect(ok).toBe(true);
    expect(mockCtx.drawImage).toHaveBeenCalledOnce();
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(clickedLinks[0]?.download).toBe('organigrama_sgc_v04.png');

    HTMLCanvasElement.prototype.getContext = origGetCtx;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
    vi.unstubAllGlobals();
  });

  it('rechaza árboles que exceden el límite de píxeles sin crear el canvas', async () => {
    const wideTree = {
      ...DEFAULT_ORG_DATA,
      children: Array.from({ length: 200 }, (_, index) => ({
        id: `nodo-${index}`,
        title: `CARGO ${index}`,
        style: 'primary' as const,
        type: 'line' as const,
        children: [],
      })),
    };
    await expect(exportChartToPng(wideTree, DEFAULT_META)).resolves.toBe(false);
  });

  it('devuelve false cuando el canvas no tiene contexto, la imagen falla o el blob es nulo', async () => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    const origGetCtx = HTMLCanvasElement.prototype.getContext.bind(HTMLCanvasElement.prototype);
    const origToBlob = HTMLCanvasElement.prototype.toBlob.bind(HTMLCanvasElement.prototype);

    HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
    class LoadImage {
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public set src(_val: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', LoadImage);
    await expect(exportChartToPng(DEFAULT_ORG_DATA, DEFAULT_META)).resolves.toBe(false);

    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(null));
    await expect(exportChartToPng(DEFAULT_ORG_DATA, DEFAULT_META)).resolves.toBe(false);

    class FailImage {
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public set src(_val: string) {
        this.onerror?.();
      }
    }
    vi.stubGlobal('Image', FailImage);
    await expect(exportChartToPng(DEFAULT_ORG_DATA, DEFAULT_META)).resolves.toBe(false);

    HTMLCanvasElement.prototype.getContext = origGetCtx;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
    vi.unstubAllGlobals();
  });
});
