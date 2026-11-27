import { categories, categoryIds, movementTypes, typeLabels } from '../domain/categories';
import { formatLocalDate } from '../domain/dates';
import { formatUsd } from '../domain/money';
import { filterTransactions, hasFilters } from '../domain/filters';
import type { Filters } from '../domain/filters';
import { summarize } from '../domain/calculations';
import type { Transaction } from '../schemas/transaction.schema';
import { element, populateCategories, updateText } from './dom';

export function initializeHistory(root: Document, getTransactions: () => readonly Transaction[]) {
  const table = element(root, '#history-table', HTMLTableElement);
  const rows = element(root, '#history-rows', HTMLTableSectionElement);
  const rowTemplate = element(root, '#movement-row', HTMLTemplateElement);
  const search = element(root, '#search', HTMLInputElement);
  const category = element(root, '#filter-category', HTMLSelectElement);
  const type = element(root, '#filter-type', HTMLSelectElement);
  const result = element(root, '#history-result', HTMLElement);
  const clear = element(root, '#clear-filters', HTMLButtonElement);
  const empty = element(root, '#history-empty', HTMLElement);
  const emptyTitle = element(root, '#empty-title', HTMLElement);
  const emptyDescription = element(root, '#empty-description', HTMLElement);
  populateCategories(category, categoryIds);

  function render() {
    const filters: Filters = {
      query: search.value,
      type: movementTypes.find((id) => id === type.value) ?? '',
      category: categoryIds.find((id) => id === category.value) ?? '',
    };
    const active = hasFilters(filters);
    const transactions = getTransactions();
    const shown = active ? filterTransactions(transactions, filters) : transactions;
    const count = shown.length === 1 ? '1 movimiento' : `${shown.length} movimientos`;
    const summary = active
      ? `Mostrando ${count} · Neto filtrado: ${formatUsd(summarize(shown).net, true)}`
      : count;
    updateText(result, summary);
    clear.hidden = !active;
    table.hidden = shown.length === 0;
    empty.hidden = shown.length !== 0;
    if (shown.length === 0) {
      updateText(emptyTitle, active ? 'Sin coincidencias' : 'Todavía no hay movimientos');
      updateText(emptyDescription, active
        ? 'Prueba otra búsqueda o limpia los filtros.'
        : 'Registra un ingreso o un gasto para empezar tu historial.');
    }

    const fragment = root.createDocumentFragment();
    for (const entry of shown) {
      const row = rowTemplate.content.cloneNode(true);
      if (!(row instanceof DocumentFragment)) continue;
      const date = root.createElement('time');
      element(row, '.row-date', HTMLTableCellElement).append(date);
      date.dateTime = entry.date;
      date.textContent = formatLocalDate(entry.date);
      const printedDate = date.textContent;
      element(row, '.description', HTMLElement).textContent = entry.description;
      const categoryLabel = categories[entry.category].label;
      element(row, '.category-tag', HTMLElement).textContent = categoryLabel;
      element(row, '.mobile-category', HTMLElement).textContent = categoryLabel;

      const amount = element(row, '.row-value', HTMLElement);
      amount.textContent = formatUsd(entry.type === 'income' ? entry.amountCents : -entry.amountCents, true);
      amount.classList.add(entry.type);
      element(row, '.row-type', HTMLElement).textContent = `${typeLabels[entry.type]}: `;

      const button = element(row, '.delete', HTMLButtonElement);
      button.dataset.delete = entry.id;
      button.setAttribute('aria-label', `Eliminar movimiento: ${entry.description}, ${printedDate}`);
      fragment.append(row);
    }
    rows.replaceChildren(fragment);
  }

  function clearFilters() {
    search.value = '';
    type.value = '';
    category.value = '';
    render();
  }

  search.addEventListener('input', render);
  type.addEventListener('change', render);
  category.addEventListener('change', render);
  clear.addEventListener('click', () => {
    clearFilters();
    search.focus();
  });

  return { render, clearFilters, rows };
}
