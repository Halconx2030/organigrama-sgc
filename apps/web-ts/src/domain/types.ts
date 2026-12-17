/**
 * Contratos de tipos del dominio para el Editor de Organigrama SGC.
 */

export type NodeStyle = 'primary' | 'highlight' | 'soft';
export type RelationType = 'line' | 'staff';

export interface NodePosition {
  readonly x: number;
  readonly y: number;
}

export interface OrgNode {
  readonly id: string;
  readonly title: string;
  readonly style: NodeStyle;
  readonly type: RelationType;
  readonly holder?: string;
  readonly positions?: number;
  readonly vacancies?: number;
  readonly position?: NodePosition;
  readonly children: readonly OrgNode[];
}

export interface VersionEntry {
  readonly ver: string;
  readonly desc: string;
  readonly resp: string;
  readonly date: string;
}

export interface DocumentMeta {
  readonly logo: string;
  readonly logoImage: string;
  readonly version: string;
  readonly date: string;
  readonly preparedBy: string;
  readonly preparedRole: string;
  readonly reviewedBy: string;
  readonly reviewedRole: string;
  readonly approvedBy: string;
  readonly approvedRole: string;
  readonly versions: readonly VersionEntry[];
}

export interface OrgChartDocumentV1 {
  readonly schemaVersion: 1;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
  readonly exportedAt?: string;
}

export interface CompanyTheme {
  readonly primaryColor: string;
  readonly highlightColor: string;
  readonly softColor: string;
}

export interface OrgChartEntry {
  readonly chartId: string;
  readonly name: string;
  readonly updatedAt: string;
  readonly orgTree: OrgNode;
  readonly docMeta: DocumentMeta;
}

export interface CompanyProfile {
  readonly companyId: string;
  readonly name: string;
  readonly taxId?: string;
  readonly defaultLogoText: string;
  readonly defaultLogoImage?: string;
  readonly theme: CompanyTheme;
  readonly charts: readonly OrgChartEntry[];
}

export interface MultiCompanyWorkspace {
  readonly schemaVersion: 2;
  readonly activeCompanyId: string;
  readonly activeChartId: string;
  readonly companies: readonly CompanyProfile[];
}

export interface NodeLookupResult {
  readonly node: OrgNode;
  readonly parent: OrgNode | null;
}

export interface TreeOperationSuccess {
  readonly ok: true;
  readonly tree: OrgNode;
  readonly affectedNodeId: string;
}

export interface TreeOperationFailure {
  readonly ok: false;
  readonly reason: string;
}

export type TreeOperationResult = TreeOperationSuccess | TreeOperationFailure;
