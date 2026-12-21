import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORG_DATA,
  type OrgNode,
  addChildNode,
  deleteNode,
  duplicateBranch,
  findNodeAndParent,
  isDescendant,
  moveSibling,
  reparentNode,
  updateNode,
} from '../../src/domain/index.ts';

describe('domain/tree-ops', () => {
  it('encuentra nodos y verifica descendencia correctamente', () => {
    const found = findNodeAndParent('enc-turno', DEFAULT_ORG_DATA);
    expect(found?.node.title).toBe('ENCARGADO DE TURNO');
    expect(found?.parent?.id).toBe('sup-zonal');
    expect(isDescendant(DEFAULT_ORG_DATA, 'aux-op')).toBe(true);
    expect(isDescendant(DEFAULT_ORG_DATA, 'no-existe')).toBe(false);
  });

  it('reordena únicamente entre hermanos del mismo tipo (line vs staff)', () => {
    const moved = moveSibling(DEFAULT_ORG_DATA, 'adm-cert', 1);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const jefe = findNodeAndParent('jefe-procesos', moved.tree);
    const lineIds = jefe?.node.children.filter((c) => c.type === 'line').map((c) => c.id);
    expect(lineIds).toEqual(['analista-remu', 'adm-cert', 'analista-rrhh']);
  });

  it('impide reasignar dentro de la propia rama o bajo un nodo staff', () => {
    const cycleRes = reparentNode(DEFAULT_ORG_DATA, 'sub-operaciones', 'enc-turno');
    expect(cycleRes.ok).toBe(false);

    const staffRes = reparentNode(DEFAULT_ORG_DATA, 'jefa-cuentas', 'asist-op');
    expect(staffRes.ok).toBe(false);
  });

  it('reasigna un cargo a otro superior válido sin mutar el árbol original', () => {
    const res = reparentNode(DEFAULT_ORG_DATA, 'jefa-cuentas', 'sub-operaciones');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const newParent = findNodeAndParent('sub-operaciones', res.tree);
    expect(newParent?.node.children.some((c) => c.id === 'jefa-cuentas')).toBe(true);
    expect(DEFAULT_ORG_DATA.children.some((c) => c.id === 'jefa-cuentas')).toBe(true);
  });

  it('agrega y elimina nodos respetando restricciones de raíz y staff', () => {
    const staffAdd = addChildNode(DEFAULT_ORG_DATA, 'asist-op', 'line');
    expect(staffAdd.ok).toBe(false);

    const added = addChildNode(DEFAULT_ORG_DATA, 'jefa-cuentas', 'staff', 'nuevo-staff');
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(findNodeAndParent('nuevo-staff', added.tree)?.node.type).toBe('staff');

    const rootDel = deleteNode(added.tree, 'root');
    expect(rootDel.ok).toBe(false);

    const deleted = deleteNode(added.tree, 'nuevo-staff');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(findNodeAndParent('nuevo-staff', deleted.tree)).toBeNull();
  });

  function patchedTree(tree: OrgNode, patch: Parameters<typeof updateNode>[2]): OrgNode {
    const res = updateNode(tree, 'asist-com', patch);
    if (!res.ok) throw new Error(res.reason);
    return res.tree;
  }

  function nodeAt(tree: OrgNode): OrgNode {
    const found = findNodeAndParent('asist-com', tree);
    if (!found) throw new Error('nodo no encontrado');
    return found.node;
  }

  it('actualiza, preserva y limpia titular, dotación y vacantes', () => {
    const updatedTree = patchedTree(DEFAULT_ORG_DATA, {
      holder: '  Ana Pérez  ',
      positions: 3,
      vacancies: 1,
    });
    expect(nodeAt(updatedTree)).toMatchObject({
      holder: 'Ana Pérez',
      positions: 3,
      vacancies: 1,
    });

    const renamedTree = patchedTree(updatedTree, { title: 'NUEVO CARGO' });
    expect(nodeAt(renamedTree)).toMatchObject({
      holder: 'Ana Pérez',
      positions: 3,
      vacancies: 1,
    });

    const clearedTree = patchedTree(updatedTree, {
      holder: null,
      positions: null,
      vacancies: null,
    });
    const clearedNode = nodeAt(clearedTree);
    expect(Object.keys(clearedNode)).not.toContain('holder');
    expect(Object.keys(clearedNode)).not.toContain('positions');
    expect(Object.keys(clearedNode)).not.toContain('vacancies');

    const blankTree = patchedTree(updatedTree, { holder: '   ' });
    expect(Object.keys(nodeAt(blankTree))).not.toContain('holder');
  });

  it('rechaza titular, dotación y vacantes inválidas en updateNode', () => {
    expect(updateNode(DEFAULT_ORG_DATA, 'asist-com', { holder: 'x'.repeat(121) })).toEqual({
      ok: false,
      reason: 'El titular no puede superar 120 caracteres.',
    });
    expect(updateNode(DEFAULT_ORG_DATA, 'asist-com', { positions: -1 }).ok).toBe(false);
    expect(updateNode(DEFAULT_ORG_DATA, 'asist-com', { positions: 1.5 }).ok).toBe(false);
    expect(updateNode(DEFAULT_ORG_DATA, 'asist-com', { vacancies: -1 }).ok).toBe(false);
    expect(updateNode(DEFAULT_ORG_DATA, 'asist-com', { vacancies: 1 })).toEqual({
      ok: false,
      reason: 'Las vacantes requieren una dotación definida.',
    });
    expect(
      updateNode(DEFAULT_ORG_DATA, 'asist-com', { positions: 1, vacancies: 2 }),
    ).toEqual({
      ok: false,
      reason: 'Las vacantes no pueden superar la dotación.',
    });
    const positioned = updateNode(DEFAULT_ORG_DATA, 'asist-com', { positions: 2, vacancies: 1 });
    expect(positioned.ok).toBe(true);
    if (positioned.ok) {
      expect(updateNode(positioned.tree, 'asist-com', { positions: null })).toEqual({
        ok: false,
        reason: 'Las vacantes requieren una dotación definida.',
      });
    }
    expect(updateNode(DEFAULT_ORG_DATA, 'no-existe', { title: 'X' }).ok).toBe(false);
  });

  it('impide convertir a staff un nodo con hijos o la raíz', () => {
    const rootStaff = updateNode(DEFAULT_ORG_DATA, 'root', { type: 'staff' });
    expect(rootStaff.ok).toBe(false);

    const parentStaff = updateNode(DEFAULT_ORG_DATA, 'jefe-procesos', { type: 'staff' });
    expect(parentStaff.ok).toBe(false);

    const leafOk = updateNode(DEFAULT_ORG_DATA, 'asist-com', { title: 'NUEVO TÍTULO', style: 'soft' });
    expect(leafOk.ok).toBe(true);
  });

  it('duplica una rama completa con IDs nuevos, tras el original y sin posiciones manuales', () => {
    const withPositions: OrgNode = {
      id: 'root',
      title: 'GERENTE',
      style: 'primary',
      type: 'line',
      position: { x: 1, y: 2 },
      children: [
        {
          id: 'a',
          title: 'ÁREA A',
          style: 'highlight',
          type: 'line',
          holder: 'Ana',
          position: { x: 3, y: 4 },
          children: [
            {
              id: 'a1',
              title: 'EQUIPO A1',
              style: 'soft',
              type: 'line',
              position: { x: 5, y: 6 },
              children: [],
            },
          ],
        },
        { id: 'b', title: 'ÁREA B', style: 'primary', type: 'line', children: [] },
      ],
    };
    const res = duplicateBranch(withPositions, 'a');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.tree.children.map((child) => child.id).slice(0, 2)).toEqual(['a', res.affectedNodeId]);
    expect(res.tree.children.map((child) => child.id)).toHaveLength(3);
    const clone = res.tree.children[1]!;
    expect(clone.id).not.toBe('a');
    expect(clone.title).toBe('ÁREA A');
    expect(clone.holder).toBe('Ana');
    expect(clone.style).toBe('highlight');
    expect(clone.position).toBeUndefined();
    expect(clone.children).toHaveLength(1);
    expect(clone.children[0]?.id).not.toBe('a1');
    expect(clone.children[0]?.position).toBeUndefined();

    const collectIds = (node: OrgNode): string[] => [
      node.id,
      ...node.children.flatMap((child) => collectIds(child)),
    ];
    const allIds = collectIds(res.tree);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(withPositions.children).toHaveLength(2);
  });

  it('rechaza duplicar la raíz o un nodo inexistente', () => {
    const rootRes = duplicateBranch(DEFAULT_ORG_DATA, 'root');
    expect(rootRes).toEqual({
      ok: false,
      reason: 'La Gerencia General no puede duplicarse.',
    });
    expect(duplicateBranch(DEFAULT_ORG_DATA, 'no-existe').ok).toBe(false);
  });
});
