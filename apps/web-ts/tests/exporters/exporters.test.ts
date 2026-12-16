import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, DEFAULT_ORG_DATA } from '../../src/domain/index.ts';
import {
  buildChartPdf,
  exportChartToPdf,
  exportChartToPng,
  exportChartToSvg,
  getSafeVersionTag,
} from '../../src/exporters/index.ts';

const latin1 = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

describe('exporters', () => {
  it('sanitiza etiquetas de versión', () => {
    expect(getSafeVersionTag('04/final *')).toBe('04final');
    expect(getSafeVersionTag('')).toBe('01');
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

    exportChartToPdf(DEFAULT_ORG_DATA, DEFAULT_META);
    expect(createMock).toHaveBeenCalledOnce();
    expect(printSpy).not.toHaveBeenCalled();
    printSpy.mockRestore();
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
