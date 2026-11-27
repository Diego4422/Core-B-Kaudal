import { categories } from '../domain/categories';
import type { Category } from '../domain/categories';

type ElementClass<T extends Element> = { new (): T };

export function element<T extends Element>(scope: ParentNode, selector: string, kind: ElementClass<T>): T {
  const node = scope.querySelector(selector);
  if (!(node instanceof kind)) throw new Error(`No se encontró el elemento ${selector}.`);
  return node;
}

export function populateCategories(select: HTMLSelectElement, ids: readonly Category[]) {
  const previous = select.value;
  const placeholder = select.options[0].cloneNode(true);
  select.replaceChildren(placeholder, ...ids.map((id) => new Option(categories[id].label, id)));
  select.value = ids.some((id) => id === previous) ? previous : '';
}

export function updateText(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text;
}
