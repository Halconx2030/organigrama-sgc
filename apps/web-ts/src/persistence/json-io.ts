import {
  normalizeMeta,
  normalizeTree,
  type DocumentMeta,
  type MultiCompanyWorkspace,
  type OrgChartDocumentV1,
  type OrgNode,
} from '../domain/index.ts';
import { normalizeWorkspaceV2 } from './indexeddb-storage.ts';

export type ImportedPayload =
  | { readonly kind: 'workspace-v2'; readonly workspace: MultiCompanyWorkspace }
  | { readonly kind: 'chart-v1'; readonly orgTree: OrgNode; readonly docMeta?: DocumentMeta };

/**
 * Serializa el organigrama activo en formato v1 compatible con el prototipo original.
 */
export function serializeChartV1(orgTree: OrgNode, docMeta: DocumentMeta): string {
  const payload: OrgChartDocumentV1 = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    orgTree,
    docMeta,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Serializa todo el espacio multi-empresa en formato v2 compatible con Python.
 */
export function serializeWorkspaceV2(workspace: MultiCompanyWorkspace): string {
  return JSON.stringify(workspace, null, 2);
}

/**
 * Parsea y valida un archivo JSON importado (v2 multi-empresa, v1 o árbol suelto).
 */
export function parseImportedPayload(jsonText: string): ImportedPayload | null {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    const v2 = normalizeWorkspaceV2(parsed);
    if (v2) {
      return { kind: 'workspace-v2', workspace: v2 };
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const validTree = normalizeTree(record['orgTree'] ?? parsed);
    if (!validTree) return null;

    if (record['docMeta'] !== undefined) {
      return {
        kind: 'chart-v1',
        orgTree: validTree,
        docMeta: normalizeMeta(record['docMeta']),
      };
    }
    return { kind: 'chart-v1', orgTree: validTree };
  } catch {
    return null;
  }
}
