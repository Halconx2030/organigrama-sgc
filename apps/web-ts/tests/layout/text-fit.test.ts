import { describe, expect, it } from 'vitest';
import { computeAdaptiveFontSize, wrapTextLines } from '../../src/layout/index.ts';

describe('layout/text-fit', () => {
  it('normaliza texto vacío a SIN NOMBRE', () => {
    expect(wrapTextLines('   ')).toEqual(['SIN NOMBRE']);
  });

  it('divide palabras ultralargas y limita a máximo 4 líneas', () => {
    const longText = 'SUPERVISOR ZONAL ADMINISTRADOR DE CONTRATO Y OPERACIONES ESPECIALES METROPOLITANAS';
    const lines = wrapTextLines(longText, 15);
    expect(lines.length).toBeLessThanOrEqual(4);

    const ultraLongWord = wrapTextLines('ANTICONSTITUCIONALIDAD', 10);
    expect(ultraLongWord.every((l) => l.length <= 10)).toBe(true);
  });

  it('calcula tamaño de fuente acotado entre 5.5 y baseSize', () => {
    const sizeNormal = computeAdaptiveFontSize(['GERENTE'], 122, 44, false);
    const sizeStaff = computeAdaptiveFontSize(['ASISTENTE'], 104, 38, true);
    const sizeDense = computeAdaptiveFontSize(
      ['LINEA UNO LARGA', 'LINEA DOS LARGA', 'LINEA TRES', 'LINEA CUATRO'],
      104,
      38,
      true,
    );
    expect(sizeNormal).toBeLessThanOrEqual(9.2);
    expect(sizeStaff).toBeLessThanOrEqual(8.2);
    expect(sizeDense).toBeGreaterThanOrEqual(5.5);
  });
});
