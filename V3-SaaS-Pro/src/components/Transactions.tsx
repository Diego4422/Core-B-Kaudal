import { useEffect } from 'react';
import { useStore } from 'zustand';
import { categories, categoryIds, movementTypes, typeLabels } from '../domain/categories';
import { summarize } from '../domain/calculations';
import { formatLocalDate } from '../domain/dates';
import { emptyFilters, filterTransactions, hasFilters } from '../domain/filters';
import { formatUsd } from '../domain/money';
import type { Transaction } from '../schemas/transaction.schema';
import { byPeriod } from '../reporting';
import type { PreferencesStore } from '../preferences';
import { Icon } from './Icon';
import { PeriodExclusions, PeriodSelect } from './PeriodSelect';

export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <span className="section-icon">
        <Icon name="history" />
      </span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

export function TransactionTable({
  transactions,
  onRemove,
  removeDisabled = false,
}: {
  transactions: readonly Transaction[];
  removeDisabled?: boolean;
  onRemove?: (entry: Transaction, trigger: HTMLButtonElement) => void;
}) {
  return (
    <table className="transaction-table" aria-label="Movimientos">
      <thead>
        <tr>
          <th scope="col">Fecha</th>
          <th scope="col">Movimiento</th>
          <th scope="col" className="num">
            Monto (USD)
          </th>
          {onRemove && (
            <th scope="col">
              <span className="sr-only">Acciones</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {transactions.map((entry) => (
          <tr key={entry.id}>
            <td className="row-date">
              <span className="mobile-category" aria-hidden="true">
                {categories[entry.category].label}
              </span>
              <time dateTime={entry.date}>{formatLocalDate(entry.date)}</time>
            </td>
            <td className="row-details">
              <strong className="description">{entry.description}</strong>
              <span className="category-tag">{categories[entry.category].label}</span>
            </td>
            <td className="row-amount num">
              <span className="sr-only">{typeLabels[entry.type]}: </span>
              <span className={entry.type}>
                {formatUsd(entry.type === 'income' ? entry.amountCents : -entry.amountCents, true)}
              </span>
            </td>
            {onRemove && (
              <td className="row-action">
                <button
                  className="icon-button"
                  type="button"
                  disabled={removeDisabled || entry.id.startsWith('pending:')}
                  aria-label={`Eliminar movimiento: ${entry.description}`}
                  onClick={(event) => onRemove(entry, event.currentTarget)}
                >
                  <Icon name="trash" />
                </button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Movements({
  transactions,
  now,
  preferences,
  onRemove,
  removeDisabled = false,
  reviewRequired,
}: {
  transactions: readonly Transaction[];
  removeDisabled?: boolean;
  reviewRequired: boolean;
  now: Date;
  preferences: PreferencesStore;
  onRemove: (entry: Transaction, trigger: HTMLButtonElement) => void;
}) {
  const selectedPeriod = useStore(preferences, (state) => state.historyPeriod);
  const setPeriod = useStore(preferences, (state) => state.setHistoryPeriod);
  const selectedFilters = useStore(preferences, (state) => state.filters);
  const setFilters = useStore(preferences, (state) => state.setFilters);
  useEffect(() => {
    if (reviewRequired) preferences.setState({ filters: emptyFilters, historyPeriod: 'all' });
  }, [preferences, reviewRequired]);
  const filters = reviewRequired ? emptyFilters : selectedFilters;
  const period = reviewRequired ? 'all' : selectedPeriod;
  const active = hasFilters(filters) || period !== 'all';
  const shown = filterTransactions(byPeriod(transactions, period, now), filters);
  const count = shown.length === 1 ? '1 movimiento' : `${shown.length} movimientos`;

  return (
    <section className="panel history" aria-labelledby="history-title">
      <div className="panel-heading">
        <div>
          <h2 id="history-title">Historial de movimientos</h2>
          <p>Consulta ingresos y gastos registrados.</p>
        </div>
        <span className="section-icon">
          <Icon name="history" />
        </span>
      </div>
      <fieldset className="filters" disabled={reviewRequired}>
        <legend className="sr-only">Filtrar movimientos</legend>
        <label className="field search">
          <span>Buscar</span>
          <span className="search-box">
            <Icon name="search" />
            <input
              type="search"
              placeholder="Descripción o categoría"
              value={filters.query}
              onChange={(event) => setFilters({ ...filters, query: event.target.value })}
            />
          </span>
        </label>
        <label className="field">
          <span>Tipo</span>
          <select
            value={filters.type}
            onChange={(event) => {
              const type = movementTypes.find((item) => item === event.target.value) ?? '';
              setFilters({ ...filters, type });
            }}
          >
            <option value="">Todos</option>
            <option value="income">Ingresos</option>
            <option value="expense">Gastos</option>
          </select>
        </label>
        <label className="field">
          <span>Categoría</span>
          <select
            value={filters.category}
            onChange={(event) => {
              const category = categoryIds.find((item) => item === event.target.value) ?? '';
              setFilters({ ...filters, category });
            }}
          >
            <option value="">Todas</option>
            {categoryIds.map((item) => (
              <option key={item} value={item}>
                {categories[item].label}
              </option>
            ))}
          </select>
        </label>
        <PeriodSelect label="Periodo del historial" value={period} onChange={setPeriod} />
      </fieldset>
      {reviewRequired && (
        <p className="metric-note">Se muestra el historial completo durante la revisión.</p>
      )}
      <PeriodExclusions entries={transactions} period={period} now={now} />
      <div className="history-meta">
        <p role="status">
          {active
            ? `Mostrando ${count} · Neto filtrado: ${formatUsd(summarize(shown).net, true)}`
            : count}
        </p>
        {active && (
          <button
            className="text-button"
            type="button"
            onClick={(event) => {
              const search = event.currentTarget
                .closest('section')
                ?.querySelector<HTMLInputElement>('input[type=search]');
              search?.focus();
              setFilters(emptyFilters);
              setPeriod('all');
            }}
          >
            Limpiar filtros
          </button>
        )}
      </div>
      {shown.length > 0 ? (
        <TransactionTable
          transactions={shown}
          onRemove={onRemove}
          removeDisabled={removeDisabled}
        />
      ) : (
        <Empty
          title={active ? 'Sin coincidencias' : 'Todavía no hay movimientos'}
          text={
            active
              ? 'Prueba otros criterios o limpia los filtros.'
              : 'Registra un ingreso o un gasto para empezar tu historial.'
          }
        />
      )}
    </section>
  );
}
