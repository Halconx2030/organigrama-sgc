interface MenuBinding {
  readonly trigger: HTMLButtonElement;
  readonly panel: HTMLElement;
}

function enabledMenuItems(panel: HTMLElement): HTMLButtonElement[] {
  return Array.from(panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).filter(
    (item) =>
      !item.disabled &&
      item.getAttribute('aria-disabled') !== 'true' &&
      !item.classList.contains('hidden'),
  );
}

function resolveMenuTarget(
  items: HTMLButtonElement[],
  allItems: HTMLButtonElement[],
  active: Element | null,
  key: string,
): HTMLButtonElement | undefined {
  if (key === 'Home') return items[0];
  if (key === 'End') return items[items.length - 1];
  const current = active ? allItems.indexOf(active as HTMLButtonElement) : -1;
  if (current < 0) return key === 'ArrowDown' ? items[0] : items[items.length - 1];
  const step = key === 'ArrowDown' ? 1 : -1;
  for (let offset = 1; offset <= allItems.length; offset += 1) {
    const index = (current + step * offset + allItems.length * offset) % allItems.length;
    const candidate = allItems[index]!;
    if (items.includes(candidate)) return candidate;
  }
  return undefined;
}

function handleMenuNavigation(
  panel: HTMLElement,
  doc: Document,
  event: KeyboardEvent,
): void {
  const key = event.key;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return;
  const items = enabledMenuItems(panel);
  if (items.length === 0) return;
  event.preventDefault();
  const allItems = Array.from(
    panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  );
  resolveMenuTarget(items, allItems, doc.activeElement, key)?.focus();
}

/**
 * Gestiona menús desplegables accesibles de la barra superior (patrón ARIA menu).
 * Devuelve una función de limpieza para retirar todos los listeners.
 */
export function setupToolbarMenus(root: Document | HTMLElement = document): () => void {
  const doc = root instanceof Document ? root : root.ownerDocument;
  const queryRoot: ParentNode = root;
  const triggers = Array.from(
    queryRoot.querySelectorAll<HTMLButtonElement>('[aria-haspopup="true"][aria-controls]'),
  );
  const bindings: MenuBinding[] = [];

  for (const trigger of triggers) {
    const panelId = trigger.getAttribute('aria-controls');
    if (!panelId) continue;
    const panel = doc.getElementById(panelId);
    if (!panel) continue;
    bindings.push({ trigger, panel });
  }

  const cleanups: Array<() => void> = [];
  const listen = <K extends keyof HTMLElementEventMap>(
    target: EventTarget,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void => {
    target.addEventListener(type, handler as EventListener);
    cleanups.push(() => target.removeEventListener(type, handler as EventListener));
  };

  const isOpen = (binding: MenuBinding): boolean =>
    !binding.panel.classList.contains('hidden') && !binding.panel.hidden;

  const closeMenu = (binding: MenuBinding, returnFocus: boolean): void => {
    const wasOpen = isOpen(binding);
    binding.panel.classList.add('hidden');
    binding.panel.hidden = true;
    binding.trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus && wasOpen) {
      binding.trigger.focus();
    }
  };

  const closeOthers = (active: MenuBinding): void => {
    for (const other of bindings) {
      if (other !== active && isOpen(other)) closeMenu(other, false);
    }
  };

  const openMenu = (binding: MenuBinding, focusLast = false): void => {
    closeOthers(binding);
    binding.panel.hidden = false;
    binding.panel.classList.remove('hidden');
    binding.trigger.setAttribute('aria-expanded', 'true');
    const items = enabledMenuItems(binding.panel);
    if (items.length > 0) {
      (focusLast ? items[items.length - 1] : items[0])!.focus();
    }
  };

  for (const binding of bindings) {
    // Estado inicial coherente: todos los menús cerrados.
    binding.panel.classList.add('hidden');
    binding.panel.hidden = true;
    binding.trigger.setAttribute('aria-expanded', 'false');

    listen(binding.trigger, 'click', () => {
      if (isOpen(binding)) {
        closeMenu(binding, false);
      } else {
        openMenu(binding);
      }
    });

    listen(binding.trigger, 'keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu(binding, event.key === 'ArrowUp');
        return;
      }
      if (event.key === 'Escape' && isOpen(binding)) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(binding, true);
      }
    });

    listen(binding.panel, 'keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(binding, true);
        return;
      }
      if (event.key === 'Tab') {
        if (isOpen(binding)) {
          // Cierra el menú al salir con Tab sin bloquear el desplazamiento normal del foco.
          binding.trigger.focus();
          closeMenu(binding, false);
        }
        return;
      }
      handleMenuNavigation(binding.panel, doc, event);
    });
  }

  // Clic fuera de cualquier menú abierto: cerrar todos.
  listen(doc, 'click', (event) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    for (const binding of bindings) {
      if (!isOpen(binding)) continue;
      if (binding.trigger.contains(target)) continue;
      if (binding.panel.contains(target)) {
        if ((target instanceof Element) && target.closest('[role="menuitem"]')) {
          const focusWasInside = binding.panel.contains(doc.activeElement);
          closeMenu(binding, false);
          if (focusWasInside) binding.trigger.focus();
        }
        continue;
      }
      closeMenu(binding, false);
    }
  });

  return () => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    for (const binding of bindings) {
      binding.panel.classList.add('hidden');
      binding.panel.hidden = true;
      binding.trigger.setAttribute('aria-expanded', 'false');
    }
  };
}
