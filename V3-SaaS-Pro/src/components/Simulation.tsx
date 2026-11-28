import { useStore } from 'zustand';
import { normalSimulation, simulatedModes } from '../api/contracts';
import type { PreferencesStore } from '../preferences';

export function SimulationPanel({ preferences }: { preferences: PreferencesStore }) {
  const simulation = useStore(preferences, (state) => state.simulation);
  const change = useStore(preferences, (state) => state.setSimulation);
  return (
    <details className="simulation">
      <summary>Simulación de demostración</summary>
      <label className="field">
        <span>Respuesta de la API</span>
        <select
          value={simulation.mode}
          onChange={(event) => {
            const mode = simulatedModes.find((item) => item === event.target.value);
            if (mode) change({ ...simulation, mode });
          }}
        >
          <option value="normal">Normal</option>
          <option value="http">Error HTTP 500</option>
          <option value="network">Fallo de red</option>
        </select>
      </label>
      <label className="simulation-check">
        <input
          type="checkbox"
          checked={simulation.latency}
          onChange={(event) => change({ ...simulation, latency: event.target.checked })}
        />
        Latencia simulada
      </label>
      <button
        type="button"
        className="button secondary"
        onClick={() => change(normalSimulation)}
        disabled={simulation.mode === 'normal' && !simulation.latency}
      >
        Restaurar comportamiento normal
      </button>
    </details>
  );
}
