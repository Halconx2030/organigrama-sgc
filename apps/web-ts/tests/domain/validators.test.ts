import { describe, expect, it } from 'vitest';
import goldenTrees from '../../../../shared/schemas/golden-trees.json' with { type: 'json' };
import {
  DEFAULT_COMPANY_THEME,
  DEFAULT_META,
  DEFAULT_ORG_DATA,
  isValidHexColor,
  normalizeMeta,
  normalizeTheme,
  normalizeTree,
} from '../../src/domain/index.ts';

describe('domain/validators', () => {
  it('mantiene paridad exacta entre DEFAULT_ORG_DATA y golden-trees.json', () => {
    expect(DEFAULT_ORG_DATA).toEqual(goldenTrees.defaultTree);
    expect(DEFAULT_META).toEqual(goldenTrees.defaultMeta);
  });

  it('normaliza metadatos legados y bloquea logoImage que no sea data:image/', () => {
    const meta = normalizeMeta(goldenTrees.legacyV1Doc.docMeta);
    expect(meta.logo).toBe('Empresa Legada S.A.');
    expect(meta.logoImage).toBe('');
    expect(meta.preparedBy).toBe('Juan Pérez');
    expect(meta.preparedRole).toBe('Analista SGC');
    expect(meta.reviewedBy).toBe('María Soto');
    expect(meta.approvedBy).toBe('Carlos Díaz');
    expect(meta.versions).toHaveLength(2);
  });

  it('retorna DEFAULT_META cuando el payload es inválido', () => {
    expect(normalizeMeta(null)).toEqual(DEFAULT_META);
    expect(normalizeMeta('invalid')).toEqual(DEFAULT_META);
  });

  it('sanea árbol malformado: raíz siempre line, IDs únicos y staff sin hijos', () => {
    const normalized = normalizeTree(goldenTrees.malformedTree);
    expect(normalized).not.toBeNull();
    expect(normalized?.type).toBe('line');
    expect(normalized?.title).toBe('SIN NOMBRE');
    expect(normalized?.style).toBe('primary');

    const childA = normalized?.children[0];
    const childB = normalized?.children[1];
    expect(childA?.id).toBe('dup');
    expect(childA?.type).toBe('staff');
    expect(childA?.children).toHaveLength(0);
    expect(childB?.id).not.toBe('dup');
  });

  it('retorna null si el árbol no tiene title string', () => {
    expect(normalizeTree({ id: 'x' })).toBeNull();
    expect(normalizeTree(null)).toBeNull();
  });

  it('valida colores hexadecimales y normaliza temas', () => {
    expect(isValidHexColor('#12abEF')).toBe(true);
    expect(isValidHexColor('red')).toBe(false);
    expect(normalizeTheme(null)).toEqual(DEFAULT_COMPANY_THEME);
    expect(
      normalizeTheme({ primaryColor: '#112233', highlightColor: 'bad', softColor: '#445566' }),
    ).toEqual({
      primaryColor: '#112233',
      highlightColor: DEFAULT_COMPANY_THEME.highlightColor,
      softColor: '#445566',
    });
  });
});
