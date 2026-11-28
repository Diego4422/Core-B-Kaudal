import { z } from 'zod';
import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { emptyFilters } from './domain/filters';
import type { Filters } from './domain/filters';
import { periods } from './reporting';
import type { Period } from './reporting';
import { normalSimulation } from './api/contracts';
import type { Simulation } from './api/contracts';

export const PREFS_KEY = 'kaudal_v3_prefs';

const savedPreferences = z.strictObject({
  view: z.enum(['summary', 'movements']),
  summaryPeriod: z.enum(periods),
  historyPeriod: z.enum(periods),
});
type SavedPreferences = z.infer<typeof savedPreferences>;

const defaults: SavedPreferences = { view: 'summary', summaryPeriod: 'all', historyPeriod: 'all' };

interface Preferences extends SavedPreferences {
  filters: Filters;
  simulation: Simulation;
  setView: (view: SavedPreferences['view']) => void;
  setSummaryPeriod: (period: Period) => void;
  setHistoryPeriod: (period: Period) => void;
  setFilters: (filters: Filters) => void;
  setSimulation: (simulation: Simulation) => void;
}

const localPreferences: StateStorage = {
  getItem(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* La interfaz mantiene preferencias en memoria. */
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* La interfaz mantiene preferencias en memoria. */
    }
  },
};

export function createPreferences(storage: StateStorage = localPreferences) {
  return createStore<Preferences>()(
    persist(
      (set) => ({
        ...defaults,
        filters: emptyFilters,
        simulation: normalSimulation,
        setView: (view) => set({ view }),
        setSummaryPeriod: (summaryPeriod) => set({ summaryPeriod }),
        setHistoryPeriod: (historyPeriod) => set({ historyPeriod }),
        setFilters: (filters) => set({ filters }),
        setSimulation: (simulation) => set({ simulation }),
      }),
      {
        name: PREFS_KEY,
        storage: createJSONStorage(() => storage),
        partialize: ({ view, summaryPeriod, historyPeriod }) => ({
          view,
          summaryPeriod,
          historyPeriod,
        }),
        merge: (persisted, current) => ({
          ...current,
          ...(savedPreferences.safeParse(persisted).data ?? defaults),
        }),
      },
    ),
  );
}

export type PreferencesStore = ReturnType<typeof createPreferences>;
