import { useId } from 'react';
import { periodNames, periods } from '../reporting';
import type { Period } from '../reporting';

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
