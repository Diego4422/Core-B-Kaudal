import { useId } from 'react';
import { excludedFutureCount, periodNames, periods } from '../reporting';
import type { Period } from '../reporting';
import type { Transaction } from '../schemas/transaction.schema';

export function PeriodSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Period;
  onChange: (value: Period) => void;
}) {
  const id = useId();
  return (
    <label className="field period-control" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const next = periods.find((item) => item === event.currentTarget.value);
          if (next) onChange(next);
        }}
      >
        {periods.map((item) => (
          <option key={item} value={item}>
            {periodNames[item]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PeriodExclusions({
  entries,
  period,
  now,
}: {
  entries: readonly Transaction[];
  period: Period;
  now: Date;
}) {
  const count = excludedFutureCount(entries, period, now);
  if (!count) return null;
  return (
    <p className="metric-note period-note" role="status">
      {count === 1
        ? '1 movimiento con fecha posterior a hoy no incluido en este periodo.'
        : `${count} movimientos con fecha posterior a hoy no incluidos en este periodo.`}
    </p>
  );
}
