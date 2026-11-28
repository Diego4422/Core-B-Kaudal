import { describe, expect, it } from 'vitest';
import { createPreferences, PREFS_KEY } from '../src/preferences';
import type { StateStorage } from 'zustand/middleware';

function memory(initial: string | null = null) {
  let raw = initial;
  const store: StateStorage = {
    getItem: (key) => (key === PREFS_KEY ? raw : null),
    setItem(key, value) {
      if (key === PREFS_KEY) raw = value;
    },
    removeItem() {
      raw = null;
    },
  };
  return { store, saved: () => raw };
}

describe('Preferencias independientes de las transacciones', () => {
  it.each([
    '{no JSON',
    '{"state":{"view":"otro","summaryPeriod":"7","historyPeriod":"30"},"version":0}',
  ])('recupera valores predeterminados de preferencias incompatibles %s', (data) => {
    const { store } = memory(data);
    const preferences = createPreferences(store);
    expect(preferences.getState()).toMatchObject({
      view: 'summary',
      summaryPeriod: 'all',
      historyPeriod: 'all',
    });
  });

  it('persiste vista y periodos y descarta texto, simulación e historial financiero', () => {
    const { store, saved } = memory();
    const preferences = createPreferences(store);
    preferences.getState().setSummaryPeriod('7');
    preferences.getState().setHistoryPeriod('90');
    preferences.getState().setView('movements');
    preferences.getState().setSimulation({ mode: 'network', latency: true });
    preferences
      .getState()
      .setFilters({ query: 'consulta privada', type: 'income', category: 'sales' });
    const reloaded = createPreferences(store).getState();
    expect(reloaded).toMatchObject({
      view: 'movements',
      summaryPeriod: '7',
      historyPeriod: '90',
      simulation: { mode: 'normal', latency: false },
      filters: { query: '', type: '', category: '' },
    });
    expect(Object.keys(JSON.parse(saved() ?? '').state).sort()).toEqual([
      'historyPeriod',
      'summaryPeriod',
      'view',
    ]);
  });
});
