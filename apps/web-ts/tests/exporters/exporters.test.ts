import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_META, DEFAULT_ORG_DATA } from '../../src/domain/index.ts';
import {
  exportChartToPdf,
  exportChartToPng,
  exportChartToSvg,
  getSafeVersionTag,
} from '../../src/exporters/index.ts';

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

  it('invoca window.print() al exportar PDF', () => {
    vi.useFakeTimers();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    exportChartToPdf(50);
    vi.advanceTimersByTime(60);
    expect(printSpy).toHaveBeenCalledOnce();
    printSpy.mockRestore();
    vi.useRealTimers();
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
});
