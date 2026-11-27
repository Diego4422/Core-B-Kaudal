import { useId } from 'react';
import { formatLocalDate } from '../domain/dates';
import { formatUsd } from '../domain/money';
import type { Transaction } from '../schemas/transaction.schema';
import { axisTicks, groupFlow, spendByCategory } from '../reporting';
import type { Period } from '../reporting';
import { Icon } from './Icon';
import { Empty } from './Transactions';

const divisor = 100;
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function axisLabel(cents: number) {
  return cents >= 100_000
    ? `$${short.format(cents / divisor)}`
    : formatUsd(cents).replace(/\.00$/, '');
}

function shortDate(date: string) {
  return formatLocalDate(date).split(' ').slice(0, 2).join(' ');
}

export function FlowChart({
  entries,
  period,
  now,
}: {
  entries: readonly Transaction[];
  period: Period;
  now: Date;
}) {
  const heading = useId();
  const label = useId();
  const desc = useId();
  const groups = groupFlow(entries, period, now);
  const peak = groups.reduce((max, group) => Math.max(max, group.income, group.expense), 0);
  const ticks = axisTicks(peak);
  const top = ticks[3];
  const plotWidth = 323;
  const plotHeight = 112;
  const floor = 124;
  const slot = plotWidth / Math.max(1, groups.length);
  const barWidth = Math.min(27, slot / 3);
  const types = ['income', 'expense'] as const;
  return (
    <section className="panel chart flow-chart" aria-labelledby={heading}>
      <div className="panel-heading">
        <h2 id={heading}>Flujo de caja</h2>
        <span className="section-icon">
          <Icon name="flow" />
        </span>
      </div>
      {groups.length === 0 ? (
        <Empty
          title="Sin movimientos registrados para graficar"
          text="El flujo aparecerá cuando el periodo tenga movimientos."
        />
      ) : (
        <>
          <div className="legend">
            <span>
              <i className="marker income-marker" />
              Ingresos
            </span>
            <span>
              <i className="marker expense-marker" />
              Gastos
            </span>
          </div>
          <svg
            className="flow-svg"
            viewBox="0 0 394 155"
            role="img"
            aria-labelledby={label}
            aria-describedby={desc}
          >
            <title id={label}>Flujo de caja en USD</title>
            <desc id={desc}>
              Barras agrupadas de ingresos y gastos en USD. Los importes exactos están disponibles
              debajo del gráfico.
            </desc>
            {ticks.map((tick) => {
              const y = floor - (tick / top) * plotHeight;
              return (
                <g key={tick}>
                  <line x1="61" y1={y} x2="384" y2={y} className="axis-line" />
                  <text x="54" y={y} textAnchor="end" dominantBaseline="middle">
                    {axisLabel(tick)}
                  </text>
                </g>
              );
            })}
            {groups.map((group, i) => {
              const x = 61 + (i + 0.5) * slot;
              return (
                <g key={group.from}>
                  {types.map((kind, column) => {
                    const height = (group[kind] / top) * plotHeight;
                    return (
                      <rect
                        key={kind}
                        className={kind === 'income' ? 'flow-income' : 'flow-expense'}
                        x={x + (column ? 2 : -barWidth - 2)}
                        y={floor - height}
                        width={barWidth}
                        height={height}
                        rx="2"
                      >
                        <title>{`${kind === 'income' ? 'Ingresos' : 'Gastos'} de ${formatLocalDate(group.from)} a ${formatLocalDate(group.to)}: ${formatUsd(group[kind])}`}</title>
                      </rect>
                    );
                  })}
                  <text x={x} y="146" textAnchor="middle">
                    {shortDate(group.from)}
                  </text>
                </g>
              );
            })}
          </svg>
          <details className="chart-data">
            <summary>Ver importes del flujo</summary>
            <table className="chart-table">
              <caption className="sr-only">Ingresos y gastos exactos por intervalo</caption>
              <thead>
                <tr>
                  <th scope="col">Intervalo</th>
                  <th scope="col">Ingresos</th>
                  <th scope="col">Gastos</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <tr key={group.from}>
                    <th scope="row">
                      {formatLocalDate(group.from)}
                      {group.from !== group.to && <> – {formatLocalDate(group.to)}</>}
                    </th>
                    <td>{formatUsd(group.income)}</td>
                    <td>{formatUsd(group.expense)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

export function SpendChart({ entries }: { entries: readonly Transaction[] }) {
  const id = useId();
  const groups = spendByCategory(entries);
  const max = groups[0]?.cents ?? 1;
  return (
    <section className="panel chart spend-chart" aria-labelledby={id}>
      <div className="panel-heading">
        <h2 id={id}>Gastos por categoría</h2>
        <span className="section-icon">
          <Icon name="spend" />
        </span>
      </div>
      {groups.length === 0 ? (
        <Empty
          title="Sin gastos registrados para graficar"
          text="Los gastos del periodo aparecerán por categoría."
        />
      ) : (
        <ul className="spend-list">
          {groups.map((group) => (
            <li key={group.id}>
              <div className="spend-label">
                <span>{group.label}</span>
                <strong>{formatUsd(group.cents)}</strong>
              </div>
              <div className="spend-line">
                <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                  <rect width="100" height="6" className="spend-track" rx="1" />
                  <rect
                    width={(group.cents / max) * 100}
                    height="6"
                    className="spend-value"
                    rx="1"
                  />
                </svg>
                <span>{group.fraction === 0 ? '< 0,01' : percent.format(group.fraction)} %</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
