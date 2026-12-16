/**
 * Valida el contrato compartido (F-11) contra los fixtures golden.
 *
 * Web TS y Python consumen los mismos archivos en `shared/schemas`. Este test
 * comprueba que el esquema JSON 2020-12 es válido, que el workspace por
 * defecto lo cumple y que los fixtures golden se normalizan sin divergencias.
 */
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import goldenRaw from '../../../../shared/schemas/golden-trees.json';
import schemaRaw from '../../../../shared/schemas/sgc-workspace.schema.json';
import { createDefaultWorkspace, migrateV1ToWorkspace } from '../../src/domain/index.ts';
import { parseImportedPayload } from '../../src/persistence/json-io.ts';

interface JsonSchema {
  readonly $schema: string;
  readonly $id: string;
  readonly $defs: Record<string, unknown>;
  [key: string]: unknown;
}

interface GoldenFixtures {
  readonly defaultTree: unknown;
  readonly defaultMeta: unknown;
  readonly stressTree5Levels: unknown;
  readonly staffingTree: unknown;
  readonly legacyV1Doc: Record<string, unknown>;
  readonly malformedTree: unknown;
}

const schema = schemaRaw as unknown as JsonSchema;
const golden = goldenRaw as unknown as GoldenFixtures;

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateWorkspace = ajv.compile(schema);

function validateDefinition(name: string, value: unknown): boolean {
  const wrapper = {
    $schema: schema.$schema,
    $defs: schema.$defs,
    $ref: `#/$defs/${name}`,
  };
  return ajv.compile(wrapper)(value);
}

describe('contrato compartido sgc-workspace.schema.json', () => {
  it('el esquema es válido y el workspace por defecto lo cumple', () => {
    expect(ajv.validateSchema(schema)).toBe(true);
    const workspace = JSON.parse(JSON.stringify(createDefaultWorkspace())) as unknown;
    expect(validateWorkspace(workspace)).toBe(true);
  });

  it('los árboles golden cumplen la definición OrgNode', () => {
    expect(validateDefinition('OrgNode', golden.defaultTree)).toBe(true);
    expect(validateDefinition('OrgNode', golden.stressTree5Levels)).toBe(true);
    expect(validateDefinition('OrgNode', golden.staffingTree)).toBe(true);
  });

  it('los metadatos golden cumplen la definición DocumentMeta', () => {
    expect(validateDefinition('DocumentMeta', golden.defaultMeta)).toBe(true);
  });

  it('el árbol malformado es rechazado por el esquema', () => {
    expect(validateDefinition('OrgNode', golden.malformedTree)).toBe(false);
  });

  it('el documento v1 golden se migra a un workspace v2 válido', () => {
    const workspace = migrateV1ToWorkspace(golden.legacyV1Doc);
    expect(workspace).not.toBeNull();
    expect(validateWorkspace(JSON.parse(JSON.stringify(workspace)) as unknown)).toBe(true);
  });

  it('el árbol v1 golden se importa y normaliza de forma compatible', () => {
    const imported = parseImportedPayload(JSON.stringify(golden.legacyV1Doc));
    expect(imported).not.toBeNull();
    if (!imported) throw new Error('importación vacía');
    expect(imported.kind).toBe('chart-v1');
    if (imported.kind !== 'chart-v1') throw new Error('tipo inesperado');
    expect(validateDefinition('OrgNode', imported.orgTree)).toBe(true);
  });

  it('rechaza workspaces v2 incompletos o con temas inválidos', () => {
    const workspace = JSON.parse(JSON.stringify(createDefaultWorkspace())) as {
      companies: Array<{ theme: { primaryColor: string } }>;
      schemaVersion: number;
    };
    workspace.schemaVersion = 2;
    workspace.companies[0]!.theme.primaryColor = 'azul';
    expect(validateWorkspace(workspace)).toBe(false);
    const incomplete = { schemaVersion: 2, activeCompanyId: 'a', activeChartId: 'b' };
    expect(validateWorkspace(incomplete)).toBe(false);
  });
});
