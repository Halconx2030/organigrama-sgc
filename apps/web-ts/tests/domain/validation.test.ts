import { describe, expect, it } from 'vitest';
import validationRaw from '../../../../shared/schemas/validation-fixtures.json';
import {
  DEFAULT_META,
  DEFAULT_ORG_DATA,
  validateChart,
  type DocumentMeta,
  type OrgNode,
} from '../../src/domain/index.ts';

interface ValidationCase {
  readonly name: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
  readonly expected: ReturnType<typeof validateChart>;
}

const validationCases = (validationRaw as unknown as { cases: ValidationCase[] }).cases;

describe('domain/validation — fixture compartido con Python', () => {
  it.each(validationCases.map((item) => [item.name, item] as const))(
    'reproduce el reporte esperado para %s',
    (_name, item) => {
      expect(validateChart(item.orgTree, item.docMeta)).toEqual(item.expected);
    },
  );

  it('el organigrama y metadatos por defecto están limpios', () => {
    expect(validateChart(DEFAULT_ORG_DATA, DEFAULT_META)).toEqual({
      issues: [],
      errorCount: 0,
      warningCount: 0,
      ok: true,
    });
  });
});

function baseMeta(overrides: Partial<DocumentMeta> = {}): DocumentMeta {
  return {
    ...DEFAULT_META,
    versions: [{ ver: '04', desc: 'Alta', resp: 'Ana', date: '01-03-2026' }],
    ...overrides,
  };
}

function leaf(id: string, title: string, extra: Partial<OrgNode> = {}): OrgNode {
  return { id, title, style: 'primary', type: 'line', children: [], ...extra };
}

describe('domain/validation — reglas documentales', () => {
  it('marca SIN NOMBRE como título vacío y omite duplicados de títulos vacíos', () => {
    const tree: OrgNode = {
      ...leaf('root', 'sin nombre'),
      children: [leaf('a', '   '), leaf('b', 'SIN NOMBRE')],
    };
    const report = validateChart(tree, baseMeta());
    expect(report.errorCount).toBe(3);
    expect(report.issues.every((issue) => issue.code === 'EMPTY_TITLE')).toBe(true);
    expect(report.issues.map((issue) => issue.nodeId)).toEqual(['root', 'a', 'b']);
  });

  it('normaliza tildes, mayúsculas y espacios para detectar duplicados', () => {
    const tree: OrgNode = {
      ...leaf('root', 'Gerente   general'),
      children: [leaf('a', 'GERENTE GENERAL'), leaf('b', 'Gerente general')],
    };
    const report = validateChart(tree, baseMeta());
    expect(report.warningCount).toBe(3);
    expect(report.issues).toHaveLength(3);
    expect(report.issues.every((issue) => issue.code === 'DUPLICATE_TITLE')).toBe(true);
    expect(report.issues[0]?.message).toBe('Título duplicado: "GERENTE GENERAL" (3 cargos).');
  });

  it('avisa dotación sin titular y vacantes en singular/plural', () => {
    const tree: OrgNode = {
      ...leaf('root', 'GERENTE'),
      children: [
        leaf('blank-holder', 'Analista', { positions: 2, holder: '   ' }),
        leaf('one-vacancy', 'Técnico', { positions: 1, vacancies: 1, holder: 'Luis' }),
        leaf('zero-staff', 'Sin dotación', { positions: 0 }),
      ],
    };
    const report = validateChart(tree, baseMeta());
    expect(report.issues).toEqual([
      {
        code: 'MISSING_HOLDER',
        severity: 'warning',
        message: 'El cargo "Analista" tiene dotación definida sin titular.',
        nodeId: 'blank-holder',
      },
      {
        code: 'UNFILLED_VACANCIES',
        severity: 'warning',
        message: 'El cargo "Técnico" tiene 1 vacante sin cubrir.',
        nodeId: 'one-vacancy',
      },
    ]);
    expect(report.ok).toBe(false);
  });

  it('un título vacío con dotación usa SIN NOMBRE en el mensaje', () => {
    const tree: OrgNode = leaf('root', '', { positions: 1, vacancies: 3 });
    const report = validateChart(tree, baseMeta());
    expect(report.issues.map((issue) => issue.code)).toEqual([
      'EMPTY_TITLE',
      'MISSING_HOLDER',
      'UNFILLED_VACANCIES',
    ]);
    expect(report.issues[1]?.message).toBe(
      'El cargo "SIN NOMBRE" tiene dotación definida sin titular.',
    );
    expect(report.issues[2]?.message).toBe(
      'El cargo "SIN NOMBRE" tiene 3 vacantes sin cubrir.',
    );
  });

  it('valida todos los campos obligatorios de metadatos en orden fijo', () => {
    const report = validateChart(
      DEFAULT_ORG_DATA,
      {
        logo: '   ',
        logoImage: '',
        version: '',
        date: ' ',
        preparedBy: '',
        preparedRole: '',
        reviewedBy: '',
        reviewedRole: '',
        approvedBy: '',
        approvedRole: '',
        versions: [],
      },
    );
    expect(report.issues.map((issue) => issue.field)).toEqual([
      'logo',
      'version',
      'date',
      'preparedBy',
      'preparedRole',
      'reviewedBy',
      'reviewedRole',
      'approvedBy',
      'approvedRole',
      'versions',
    ]);
    expect(report.errorCount).toBe(9);
    expect(report.warningCount).toBe(1);
    expect(report.issues[0]?.message).toBe('El campo "Logo" está vacío.');
    expect(report.issues.at(-1)?.code).toBe('MISSING_VERSIONS');
  });

  it('acepta logo de imagen como sustituto del texto y marca filas vacías', () => {
    const report = validateChart(
      DEFAULT_ORG_DATA,
      baseMeta({
        logo: '',
        logoImage: 'data:image/png;base64,AAAA',
        versions: [
          { ver: '04', desc: 'Alta', resp: 'Ana', date: '01-03-2026' },
          { ver: '03', desc: ' ', resp: 'Luis', date: '' },
        ],
      }),
    );
    expect(report.issues).toEqual([
      {
        code: 'INCOMPLETE_VERSION',
        severity: 'warning',
        message: 'La fila 2 del control de cambios está incompleta.',
        field: 'versions',
      },
    ]);
    expect(report.ok).toBe(false);
  });
});
