import { useEffect, useRef, useState } from 'react';
import { createState } from '../state';
import type { AppState, ResetPlan } from '../state';
import type { ApiResponse } from '../schemas/transaction.schema';
import { StorageManager } from '../storage/StorageManager';

const defaultStorage = () => new StorageManager();
const loadingError = {
  ok: false,
  error: { code: 'loading', message: 'El historial todavía se está cargando.' },
} as const;

export function useTransactions(
  createStorage = defaultStorage,
  clock?: () => Date,
  identify?: () => string,
) {
  const engine = useRef<AppState | null>(null);
  const [snapshot, setSnapshot] = useState<ReturnType<AppState['snapshot']> | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (engine.current) return;
    const initialized = createState(createStorage(), clock, identify);
    engine.current = initialized;
    // React presenta la instantánea de la misma fuente de verdad, sin clonarla por vista.
    setSnapshot(initialized.snapshot());
  }, [createStorage, clock, identify]);

  function run<T, R extends ApiResponse<T>>(action: (state: AppState) => R, changesHistory = true) {
    const active = engine.current;
    if (!active) return loadingError;
    const result = action(active);
    if (!result.ok && result.error.code === 'conflict') setConflict(true);
    if (result.ok && changesHistory) setSnapshot(active.snapshot());
    return result;
  }

  return {
    snapshot,
    conflict,
    add: (input: unknown) => run((state) => state.add(input)),
    remove: (id: string) => run((state) => state.remove(id)),
    prepareReset: () => run((state) => state.prepareReset(), false),
    reset: (kind: 'examples' | 'empty', plan: ResetPlan) => run((state) => state.reset(kind, plan)),
  };
}
