import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import manufacturaRaw from '../../../../shared/templates/manufactura.json';
import retailRaw from '../../../../shared/templates/retail.json';
import saludRaw from '../../../../shared/templates/salud.json';
import serviciosRaw from '../../../../shared/templates/servicios.json';
import schemaRaw from '../../../../shared/schemas/sgc-workspace.schema.json';
import { INDUSTRY_TEMPLATES, listTemplates } from '../../src/domain/index.ts';

const schema = schemaRaw as {
  readonly $schema: string;
  readonly $defs: Record<string, unknown>;
};
const ajv = new Ajv2020({ allErrors: true });

function validateDefinition(name: string, value: unknown): boolean {
  const validator = ajv.compile({
    $schema: schema.$schema,
    $defs: schema.$defs,
    $ref: `#/$defs/${name}`,
  });
  return Boolean(validator(value));
}

describe('contract/templates compartidas', () => {
  it('las plantillas de industria cumplen OrgNode y DocumentMeta del esquema', () => {
    for (const template of [manufacturaRaw, retailRaw, saludRaw, serviciosRaw]) {
      expect(validateDefinition('OrgNode', template.orgTree)).toBe(true);
      expect(validateDefinition('DocumentMeta', template.docMeta)).toBe(true);
    }
  });

  it('el loader expone las 4 plantillas normalizadas contra el contrato', () => {
    expect(listTemplates()).toHaveLength(4);
    expect(INDUSTRY_TEMPLATES.map((template) => template.templateId)).toEqual([
      'manufactura',
      'salud',
      'retail',
      'servicios',
    ]);
    for (const template of INDUSTRY_TEMPLATES) {
      expect(validateDefinition('OrgNode', template.orgTree)).toBe(true);
      expect(validateDefinition('DocumentMeta', template.docMeta)).toBe(true);
    }
  });
});
