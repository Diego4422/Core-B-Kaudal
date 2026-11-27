import { acceptsCategory, categoryIds } from '../domain/categories';
import { getLocalTodayIso } from '../domain/dates';
import { formatUsd } from '../domain/money';
import type { FieldErrors, FormFields } from '../schemas/transaction.schema';
import type { AppState } from '../state';
import { conflictMessage } from '../storage/StorageManager';
import type { HistoryVersion, Persistence } from '../storage/StorageManager';
import { element, populateCategories, updateText } from './dom';
import { initializeHistory } from './history';

const persistenceCopy: Record<Exclude<Persistence, 'saved'>, string> = {
  protected: 'Se detectaron datos dañados o incompatibles. El historial original sigue protegido y los cambios se mantienen en memoria hasta que autorices su sustitución.',
  unreadable: 'No se pudo leer el historial guardado al iniciar. Para protegerlo, los cambios se mantienen solo en memoria. Puedes recargar para intentar leerlo de nuevo.',
  temporary: 'Almacenamiento local no disponible: los cambios se mantienen solo en memoria durante esta sesión.',
  conflict: conflictMessage,
};

type Confirmation = { kind: 'delete'; id: string } | { kind: 'examples' | 'empty'; version: HistoryVersion };

export function initializeApp(root: Document, state: AppState) {
  const form = element(root, '#entry-form', HTMLFormElement);
  const editable = element(root, '#entry-fields', HTMLFieldSetElement);
  const formError = element(root, '#form-error', HTMLElement);
  const formStatus = element(root, '#form-status', HTMLElement);
  const historyStatus = element(root, '#history-status', HTMLElement);
  const historyTitle = element(root, '#history-title', HTMLElement);
  const formSection = element(root, '#registrar', HTMLElement);
  const typeField = element(root, '#type-field', HTMLFieldSetElement);
  const income = element(form, '[value=income]', HTMLInputElement);
  const expense = element(form, '[value=expense]', HTMLInputElement);
  const amount = element(form, '#amount', HTMLInputElement);
  const category = element(form, '#category', HTMLSelectElement);
  const description = element(form, '#description', HTMLInputElement);
  const date = element(form, '#date', HTMLInputElement);
  const fields = { type: typeField, amount, category, description, date };
  const errorMessages = Object.fromEntries(Object.keys(fields).map((key) => [key, element(form, `#${key}-error`, HTMLElement)]));
  const storage = element(root, '#storage-panel', HTMLElement);
  const storageMessage = element(root, '#storage-message', HTMLElement);
  const storageHeading = element(root, '#storage-heading', HTMLElement);
  const recovery = element(root, '#recovery-actions', HTMLElement);
  const summary = {
    balance: element(root, '#balance', HTMLElement),
    income: element(root, '#income-total', HTMLElement),
    expense: element(root, '#expense-total', HTMLElement),
    count: element(root, '#total-count', HTMLElement),
    incomeCount: element(root, '#income-count', HTMLElement),
    expenseCount: element(root, '#expense-count', HTMLElement),
  };
  const dialog = element(root, '#confirm-dialog', HTMLDialogElement);
  const cancel = element(dialog, '#confirm-cancel', HTMLButtonElement);
  const confirm = element(dialog, '#confirm-apply', HTMLButtonElement);
  const heading = element(dialog, '#confirm-title', HTMLElement);
  const explanation = element(dialog, '#confirm-description', HTMLElement);
  const history = initializeHistory(root, () => state.snapshot().transactions);
  let pending: Confirmation | null = null;
  let focusReturn: HTMLElement | null = null;
  let hasConflict = false;
  let recoveryError = '';

  function refreshDate(reset = false) {
    const today = getLocalTodayIso();
    date.max = today;
    if (reset || !date.value) date.value = today;
  }

  function renderPersistence() {
    const persistence = hasConflict ? 'conflict' : state.snapshot().persistence;
    storage.hidden = persistence === 'saved' && !recoveryError;
    recovery.hidden = persistence !== 'protected' && persistence !== 'unreadable';
    updateText(storageHeading, persistence === 'conflict' ? 'Conflicto de historial' : 'Almacenamiento local');
    const warning = persistence === 'saved' ? '' : persistenceCopy[persistence];
    updateText(storageMessage, persistence === 'conflict' ? warning : [warning, recoveryError].filter(Boolean).join(' '));
  }

  function reportConflict() {
    hasConflict = true;
    renderPersistence();
  }

  function render() {
    const { totals } = state.snapshot();
    updateText(summary.balance, formatUsd(totals.net));
    updateText(summary.income, formatUsd(totals.income, true));
    updateText(summary.expense, formatUsd(-totals.expense));
    const total = totals.incomeCount + totals.expenseCount;
    updateText(summary.count, `${total} ${total === 1 ? 'movimiento registrado' : 'movimientos registrados'}`);
    updateText(summary.incomeCount, `${totals.incomeCount} ${totals.incomeCount === 1 ? 'ingreso' : 'ingresos'}`);
    updateText(summary.expenseCount, `${totals.expenseCount} ${totals.expenseCount === 1 ? 'gasto' : 'gastos'}`);
    renderPersistence();
    history.render();
  }

  function refreshCategories() {
    const type = income.checked ? 'income' : 'expense';
    populateCategories(category, categoryIds.filter((id) => acceptsCategory(id, type)));
  }

  function fieldError(key: keyof FormFields, message = '') {
    const control = fields[key];
    const error = errorMessages[key];
    updateText(error, message);
    error.hidden = !message;
    const targets = key === 'type' ? [income, expense] : [control];
    for (const target of targets) {
      if (message) target.setAttribute('aria-invalid', 'true');
      else target.removeAttribute('aria-invalid');
      if (key === 'type') {
        if (message) target.setAttribute('aria-describedby', error.id);
        else target.removeAttribute('aria-describedby');
      }
    }
  }

  function showFormErrors(errors: FieldErrors = {}) {
    const keys = ['type', 'amount', 'category', 'description', 'date'] as const;
    for (const key of keys) fieldError(key, errors[key]);
    const first = keys.find((key) => errors[key]);
    if (first) (first === 'type' ? income : fields[first]).focus();
  }

  function openConfirmation(action: Confirmation, opener: HTMLElement, title: string, text: string, label: string) {
    pending = action;
    focusReturn = opener;
    heading.textContent = title;
    explanation.textContent = text;
    confirm.textContent = label;
    dialog.showModal();
    cancel.focus();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    date.max = getLocalTodayIso();
    updateText(formStatus, '');
    const input: Record<keyof FormFields, string> = {
      type: income.checked ? 'income' : expense.checked ? 'expense' : '',
      amount: amount.value,
      category: category.value,
      description: description.value,
      date: date.value,
    };
    const result = state.add(input);
    if (!result.ok) {
      if (result.error.code === 'conflict') {
        reportConflict();
        updateText(formError, 'Recarga Kaudal antes de guardar. Los campos siguen en el formulario.');
      } else {
        updateText(formError, result.error.message);
      }
      showFormErrors(result.fields);
      return;
    }
    updateText(formError, '');
    showFormErrors();
    form.reset();
    refreshCategories();
    refreshDate(true);
    render();
    updateText(formStatus, result.data === 'saved'
      ? 'Movimiento guardado.'
      : 'Movimiento registrado solo en memoria. No se guardó en este dispositivo.');
    amount.focus();
  });

  for (const key of ['amount', 'category', 'description', 'date'] as const) {
    fields[key].addEventListener('input', () => fieldError(key));
  }
  typeField.addEventListener('change', () => {
    refreshCategories();
    fieldError('type');
    fieldError('category');
  });
  date.addEventListener('focus', () => refreshDate());
  element(root, '.new-link', HTMLAnchorElement).addEventListener('click', (event) => {
    event.preventDefault();
    formSection.scrollIntoView({ block: 'start' });
    amount.focus({ preventScroll: true });
  });

  history.rows.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const opener = event.target.closest('button[data-delete]');
    if (!(opener instanceof HTMLButtonElement)) return;
    const transaction = state.snapshot().transactions.find(({ id }) => id === opener.dataset.delete);
    if (!transaction) return;
    openConfirmation({ kind: 'delete', id: transaction.id }, opener, '¿Eliminar movimiento?',
      `Se quitará «${transaction.description}» del historial.`, 'Eliminar movimiento');
  });

  for (const opener of root.querySelectorAll<HTMLButtonElement>('button[data-reset]')) {
    opener.addEventListener('click', () => {
      const empty = opener.dataset.reset === 'empty';
      const prepared = state.prepareReset();
      if (!prepared.ok) {
        if (prepared.error.code === 'conflict') {
          reportConflict();
          updateText(historyStatus, 'Restablecimiento cancelado. Recarga Kaudal para revisar el historial.');
        } else {
          recoveryError = 'No se pudo comprobar el historial guardado. Vuelve a intentar o recarga Kaudal.';
          renderPersistence();
        }
        return;
      }
      recoveryError = '';
      renderPersistence();
      const persistence = state.snapshot().persistence;
      const mode = empty ? 'Se iniciará un historial vacío.' : 'Se cargarán ocho movimientos ficticios.';
      const replacement = persistence === 'protected' || persistence === 'unreadable'
        ? 'Se sustituirán los datos guardados y el historial temporal.'
        : 'Se sustituirán los movimientos del historial actual.';
      openConfirmation({ kind: empty ? 'empty' : 'examples', version: prepared.data }, opener,
        empty ? '¿Iniciar historial vacío?' : '¿Restaurar datos de ejemplo?',
        `${mode} ${replacement}`,
        empty ? 'Iniciar historial vacío' : 'Restaurar ejemplo');
    });
  }

  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (focusReturn?.isConnected && focusReturn.getClientRects().length > 0) focusReturn.focus();
    else historyTitle.focus();
    pending = null;
    focusReturn = null;
  });
  confirm.addEventListener('click', () => {
    if (!pending) return;
    const action = pending;
    const result = action.kind === 'delete' ? state.remove(action.id) : state.reset(action.kind, action.version);
    dialog.close();
    if (!result.ok) {
      if (result.error.code === 'conflict') {
        reportConflict();
        updateText(historyStatus, 'Cambio cancelado. Recarga Kaudal para revisar el historial.');
      } else if (action.kind !== 'delete') {
        recoveryError = 'No se pudo guardar el reemplazo. Se conservaron los movimientos de esta sesión.';
        renderPersistence();
        updateText(historyStatus, 'No se guardó el reemplazo.');
      } else {
        updateText(historyStatus, result.error.message);
      }
      return;
    }
    if (action.kind !== 'delete') {
      recoveryError = '';
      history.clearFilters();
    }
    render();
    const message: Record<Confirmation['kind'], string> = {
      delete: 'Movimiento eliminado',
      empty: 'Historial vacío iniciado',
      examples: 'Datos de ejemplo restaurados',
    };
    updateText(historyStatus, result.data === 'saved'
      ? `${message[action.kind]}.`
      : `${message[action.kind]} solo en memoria. No se guardó en este dispositivo.`);
  });

  refreshCategories();
  refreshDate(true);
  render();
  editable.disabled = false;
  element(root, '#filters', HTMLFieldSetElement).disabled = false;
  element(root, '#header-actions', HTMLElement).hidden = false;
  element(root, '#mobile-tools', HTMLElement).hidden = false;
}
