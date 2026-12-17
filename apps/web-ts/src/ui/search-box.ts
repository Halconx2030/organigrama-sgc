import type { OrgNode } from '../domain/index.ts';
import type { WorkspaceStore } from '../state/index.ts';

export interface SearchMatch {
  readonly nodeId: string;
  readonly title: string;
  readonly path: readonly string[];
}

/**
 * Normaliza texto para búsquedas sin distinguir mayúsculas ni acentos.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function collectMatches(
  node: OrgNode,
  normalizedQuery: string,
  parentPath: readonly string[],
  acc: SearchMatch[],
): void {
  const path = [...parentPath, node.title];
  if (normalizeSearchText(node.title).includes(normalizedQuery)) {
    acc.push({ nodeId: node.id, title: node.title, path });
  }
  for (const child of node.children) {
    collectMatches(child, normalizedQuery, path, acc);
  }
}

/**
 * Busca cargos en preorden (raíz primero) por subcadena normalizada.
 */
export function searchTree(tree: OrgNode, query: string): SearchMatch[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [];
  const matches: SearchMatch[] = [];
  collectMatches(tree, normalizedQuery, [], matches);
  return matches;
}

/**
 * Controlador del buscador de cargos del panel lateral.
 */
export class SearchBoxController {
  private matches: SearchMatch[] = [];
  private readonly onWindowKeydown = (event: KeyboardEvent): void => {
    if (event.altKey) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() !== 'f') return;
    const input = document.getElementById('searchInput') as HTMLInputElement | null;
    if (!input) return;
    event.preventDefault();
    input.focus();
  };

  public constructor(private readonly store: WorkspaceStore) {}

  public bindEvents(): void {
    const input = document.getElementById('searchInput') as HTMLInputElement | null;
    const results = document.getElementById('searchResults');

    input?.addEventListener('input', () => {
      this.updateResults(input.value);
    });
    input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.updateResults(input.value);
        const first = this.matches[0];
        if (first) this.chooseMatch(first);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        input.value = '';
        this.matches = [];
        if (results) {
          results.innerHTML = '';
          results.classList.add('hidden');
        }
        input.blur();
      }
    });

    document.getElementById('btnFocusSearch')?.addEventListener('click', () => {
      input?.focus();
    });

    window.addEventListener('keydown', this.onWindowKeydown);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onWindowKeydown);
  }

  private updateResults(query: string): void {
    const results = document.getElementById('searchResults');
    this.matches = searchTree(this.store.getSnapshot().activeChart.orgTree, query);
    if (!results) return;

    results.innerHTML = '';
    if (!normalizeSearchText(query)) {
      results.classList.add('hidden');
      return;
    }

    results.classList.remove('hidden');
    if (this.matches.length === 0) {
      const emptyItem = document.createElement('li');
      emptyItem.className = 'search-empty';
      emptyItem.textContent = 'Sin resultados';
      results.appendChild(emptyItem);
      return;
    }

    for (const match of this.matches) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-hit';
      button.setAttribute('data-search-node-id', match.nodeId);

      const title = document.createElement('span');
      title.className = 'search-hit-title';
      title.textContent = match.title;

      const route = document.createElement('span');
      route.className = 'search-hit-route';
      route.textContent = match.path.join(' › ');

      button.appendChild(title);
      button.appendChild(route);
      button.addEventListener('click', () => this.chooseMatch(match));
      item.appendChild(button);
      results.appendChild(item);
    }
  }

  private chooseMatch(match: SearchMatch): void {
    this.store.selectNode(match.nodeId);
    this.matches = [];
    const results = document.getElementById('searchResults');
    if (results) {
      results.innerHTML = '';
      results.classList.add('hidden');
    }

    document
      .querySelector(`[data-node-id="${match.nodeId}"]`)
      ?.scrollIntoView?.({ block: 'center', inline: 'center' });
    document.getElementById('inputTitle')?.focus();
  }
}
