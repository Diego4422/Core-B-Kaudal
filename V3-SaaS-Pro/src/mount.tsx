import { Profiler, StrictMode } from 'react';
import type { ProfilerOnRenderCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import type { Runtime } from './runtime';

const recordRender: ProfilerOnRenderCallback = (
  id,
  phase,
  actualDuration,
  baseDuration,
  start,
  end,
) => {
  performance.measure(`Kaudal/${id}`, {
    start,
    end,
    detail: { phase, actualDuration, baseDuration },
  });
};

export function mount(root: HTMLElement, runtime: Runtime) {
  const app = (
    <QueryClientProvider client={runtime.client}>
      <App runtime={runtime} />
    </QueryClientProvider>
  );
  const profile = import.meta.env.DEV && new URLSearchParams(location.search).has('perfil');
  createRoot(root).render(
    <StrictMode>
      {profile ? (
        <Profiler id="Dashboard" onRender={recordRender}>
          {app}
        </Profiler>
      ) : (
        app
      )}
    </StrictMode>,
  );
}
