import { summarize } from '../domain/calculations';
import { formatUsd } from '../domain/money';
import { byPeriod } from '../reporting';
import type { Period } from '../reporting';
import type { Transaction } from '../schemas/transaction.schema';
import { FlowChart, SpendChart } from './Charts';
import { Icon } from './Icon';
import { PeriodExclusions, PeriodSelect } from './PeriodSelect';
import { Empty, TransactionTable } from './Transactions';

export function Summary({
  transactions,
  period,
  now,
  onPeriod,
  onHistory,
}: {
  transactions: readonly Transaction[];
  period: Period;
  now: Date;
  onPeriod: (period: Period) => void;
  onHistory: () => void;
}) {
  const entries = byPeriod(transactions, period, now);
  const totals = summarize(entries);
  const count = entries.length;
  return (
    <>
      <section aria-label="Indicadores financieros">
        <div className="summary-heading">
          <h2>Indicadores financieros</h2>
          <PeriodSelect label="Periodo del resumen" value={period} onChange={onPeriod} />
        </div>
        <PeriodExclusions entries={transactions} period={period} now={now} />
        <div className="metrics">
          <article className="metric balance">
            <div className="metric-top">
              <h2>{period === 'all' ? 'Balance neto acumulado' : 'Balance neto del periodo'}</h2>
              <span className="section-icon">
                <Icon name="wallet" />
              </span>
            </div>
            <p className="figure" data-testid="balance">
              {formatUsd(totals.net)}
            </p>
            <p className="metric-note">
              {count} {count === 1 ? 'movimiento registrado' : 'movimientos registrados'}
            </p>
          </article>
          <article className="metric">
            <div className="metric-top">
              <h2>Total de ingresos</h2>
              <span className="section-icon income">
                <Icon name="income" />
              </span>
            </div>
            <p className="figure income">{formatUsd(totals.income, true)}</p>
            <p className="metric-note">
              {totals.incomeCount} {totals.incomeCount === 1 ? 'ingreso' : 'ingresos'}
            </p>
          </article>
          <article className="metric">
            <div className="metric-top">
              <h2>Total de gastos</h2>
              <span className="section-icon expense">
                <Icon name="expense" />
              </span>
            </div>
            <p className="figure expense">{formatUsd(-totals.expense)}</p>
            <p className="metric-note">
              {totals.expenseCount} {totals.expenseCount === 1 ? 'gasto' : 'gastos'}
            </p>
          </article>
        </div>
      </section>
      <div className="charts">
        <FlowChart entries={entries} now={now} period={period} />
        <SpendChart entries={entries} />
      </div>
      <section className="panel recent" aria-labelledby="recent-title">
        <div className="panel-heading">
          <h2 id="recent-title">Movimientos recientes</h2>
          <button className="button secondary" type="button" onClick={onHistory}>
            Ver historial
          </button>
        </div>
        {entries.length ? (
          <TransactionTable transactions={entries.slice(0, 5)} />
        ) : (
          <Empty
            title="Sin movimientos en el periodo"
            text="Selecciona otro periodo o registra un movimiento."
          />
        )}
      </section>
    </>
  );
}
