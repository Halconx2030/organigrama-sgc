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
    expect(isValidHexColor(123)).toBe(false);
    expect(normalizeTheme(null)).toEqual(DEFAULT_COMPANY_THEME);
    expect(
      normalizeTheme({ primaryColor: '#112233', highlightColor: 'bad', softColor: '#445566' }),
    ).toEqual({
      primaryColor: '#112233',
      highlightColor: DEFAULT_COMPANY_THEME.highlightColor,
      softColor: '#445566',
    });
    expect(
      normalizeTheme({ primaryColor: '#112233', highlightColor: '#223344', softColor: '#445566' }),
    ).toEqual({ primaryColor: '#112233', highlightColor: '#223344', softColor: '#445566' });
  });

  it('normaliza metadatos con claves legadas, versiones mixtas y logo seguro', () => {
    const meta = normalizeMeta({
      logo: 'Legado',
      logoImage: 'data:image/png;base64,AAA',
      elaborado: 'Ana',
      cargoElab: 'Jefa',
      revisado: 'Luis',
      cargoRev: 'Revisor',
      aprobado: 'Eva',
      cargoApr: 'Directora',
      versions: [
        { ver: 3, desc: 'Cambio', resp: 'Ana', date: '2026-01-01' },
        { ver: {}, desc: 9, resp: null, date: 42 },
        'invalida',
      ],
    });
    expect(meta.logo).toBe('Legado');
    expect(meta.logoImage).toBe('data:image/png;base64,AAA');
    expect(meta.preparedBy).toBe('Ana');
    expect(meta.preparedRole).toBe('Jefa');
    expect(meta.reviewedBy).toBe('Luis');
    expect(meta.reviewedRole).toBe('Revisor');
    expect(meta.approvedBy).toBe('Eva');
    expect(meta.approvedRole).toBe('Directora');
    expect(meta.versions).toHaveLength(2);
    expect(meta.versions[0]?.ver).toBe('3');

    const defaults = normalizeMeta({ versions: 'no-es-array', logoImage: 'https://peligro' });
    expect(defaults.versions).toEqual(DEFAULT_META.versions);
    expect(defaults.logoImage).toBe('');
  });

  it('sanea titular, dotación y vacantes con clamp y omite propiedades ausentes', () => {
    const tree = normalizeTree({
      id: 'r',
      title: 'Raíz',
      holder: '  María José Muñoz  ',
      positions: 3,
      vacancies: 5,
      children: [
        {
          id: 'staff',
          title: 'ANALISTA',
          type: 'staff',
          holder: 123,
          positions: -1,
          vacancies: 2,
        },
      ],
    });
    expect(tree).not.toBeNull();
    if (!tree) return;
    expect(tree.holder).toBe('María José Muñoz');
    expect(tree.positions).toBe(3);
    expect(tree.vacancies).toBe(3);
    const staff = tree.children[0]!;
    expect(staff.holder).toBeUndefined();
    expect(staff.positions).toBeUndefined();
    expect(staff.vacancies).toBeUndefined();
    expect(Object.keys(staff)).not.toContain('holder');
    expect(Object.keys(staff)).not.toContain('positions');
    expect(Object.keys(staff)).not.toContain('vacancies');
  });

  it('trunca titular largo y descarta números inválidos en normalizeTree', () => {
    const longHolder = normalizeTree({ title: 'X', holder: 'x'.repeat(130) })!;
    expect(longHolder.holder).toBe('x'.repeat(120));

    const invalidNumbers = normalizeTree({
      title: 'X',
      holder: '   ',
      positions: 1.5,
      vacancies: 2,
    })!;
    expect(invalidNumbers.holder).toBeUndefined();
    expect(invalidNumbers.positions).toBeUndefined();
    expect(invalidNumbers.vacancies).toBeUndefined();

    const nonNumeric = normalizeTree({ title: 'X', positions: '3', vacancies: '2' })!;
    expect(nonNumeric.positions).toBeUndefined();
    expect(nonNumeric.vacancies).toBeUndefined();
  });

  it('sanea IDs vacíos, tipos/estilos inválidos e hijos nulos', () => {
    const tree = normalizeTree({
      id: '   ',
      title: '  ',
      type: 'desconocido',
      style: 'desconocido',
      children: [null, 42, { id: 'hijo', title: 'HIJO', type: 'desconocido', style: 'soft' }],
    });
    expect(tree?.id).toBe('node-1');
    expect(tree?.title).toBe('SIN NOMBRE');
    expect(tree?.type).toBe('line');
    expect(tree?.style).toBe('primary');
    expect(tree?.children).toHaveLength(1);
    expect(tree?.children[0]?.id).toBe('hijo');
    expect(tree?.children[0]?.style).toBe('soft');
  });
});
