import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { Brand, Icon } from './components/Icon';
import { ConfirmDialog } from './components/ConfirmDialog';
import type { EntryDialog } from './components/EntryDialog';
import { Movements } from './components/Transactions';
import { Summary } from './components/Summary';
import { SimulationPanel } from './components/Simulation';
import { Skeleton } from './components/Skeleton';
import { mutationMessage, useHistory } from './hooks/useHistory';
import { conflictMessage } from './storage/StorageManager';
import type { WriteResult } from './hooks/useHistory';
import type { History, ResetTicket } from './api/contracts';
import type { Runtime } from './runtime';
import type { Transaction } from './schemas/transaction.schema';

type Pending =
  | { kind: 'entry'; trigger: HTMLElement; Panel: typeof EntryDialog }
  | { kind: 'delete'; trigger: HTMLElement; entry: Transaction }
  | { kind: 'reset'; trigger: HTMLElement; reset: 'examples' | 'empty'; plan: ResetTicket };

const views = [
  { id: 'summary', name: 'Resumen', icon: 'dashboard' },
  { id: 'movements', name: 'Movimientos', icon: 'history' },
] as const;

const warnings: Record<Exclude<History['persistence'], 'saved'>, string> = {
  conflict: conflictMessage,
  protected:
    'Se detectaron datos dañados o incompatibles. El original permanece protegido y los cambios quedan en memoria hasta que confirmes su sustitución.',
  unreadable:
    'No se pudo leer el historial guardado. Kaudal protege el original y mantiene los cambios en memoria.',
  temporary:
    'Los cambios de esta sesión se mantienen en memoria. El historial del dispositivo no está actualizado.',
};

export function App({ runtime }: { runtime: Runtime }) {
  const { preferences, clock } = runtime;
  const view = useStore(preferences, (state) => state.view);
  const setView = useStore(preferences, (state) => state.setView);
  const period = useStore(preferences, (state) => state.summaryPeriod);
  const setPeriod = useStore(preferences, (state) => state.setSummaryPeriod);
  const simulated = useStore(
    preferences,
    (state) => state.simulation.mode !== 'normal' || state.simulation.latency,
  );
  const model = useHistory(runtime);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [openingEntry, setOpeningEntry] = useState(false);
  const entryLock = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const prepareLock = useRef(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousView = useRef(view);

  const history = model.query.data;
  const queryError = model.query.error;
  const persistence = history?.persistence ?? 'saved';
  const writing = model.pending || preparing;
  const lockedWrites = model.writeBlocked;
  const needsReview = model.verification !== 'ready';
  const busy = writing || openingEntry;
  const transportStatus = model.pending
    ? history?.provisional
      ? 'Operación pendiente · Vista provisional'
      : 'Operación pendiente'
    : !model.available
      ? 'Transporte local interrumpido'
      : model.verification === 'uncertain'
        ? 'Historial sin confirmar'
        : model.verification === 'review'
          ? 'Historial verificado · Revisión pendiente'
          : openingEntry
            ? 'Abriendo formulario'
            : preparing
              ? 'Comprobando historial'
              : model.query.isFetching
                ? history
                  ? 'Actualizando historial'
                  : 'Consultando historial'
                : queryError
                  ? 'Consulta interrumpida'
                  : runtime.transport === 'memory'
                    ? 'Transporte en memoria'
                    : simulated
                      ? 'Simulación activa'
                      : 'API local de demostración';

  useEffect(() => {
    if (previousView.current !== view) heading.current?.focus();
    previousView.current = view;
  }, [view]);

  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  function review() {
    if (pending?.kind === 'entry') setReviewing(true);
    else setPending(null);
    setView('movements');
  }

  function close() {
    if (needsReview) review();
    else {
      setReviewing(false);
      setPending(null);
    }
  }

  function complete(label: string, result: WriteResult) {
    setError('');
    const persisted =
      result.persistence === 'saved'
        ? `${label}.`
        : `${label} solo en memoria. No se guardó el cambio en este dispositivo.`;
    setFeedback(result.reconciled ? `Historial verificado. ${persisted}` : persisted);
    setReviewing(false);
    setPending(null);
  }

  async function openEntry(trigger: HTMLElement) {
    if (entryLock.current || lockedWrites) return;
    if (reviewing && pending?.kind === 'entry') {
      setReviewing(false);
      return;
    }
    entryLock.current = true;
    setOpeningEntry(true);
    setFeedback('');
    setError('');
    try {
      const { EntryDialog: Panel } = await import('./components/EntryDialog');
      setPending((current) => current ?? { kind: 'entry', trigger, Panel });
    } catch {
      setError('No se pudo abrir el formulario. Inténtalo de nuevo.');
    } finally {
      entryLock.current = false;
      setOpeningEntry(false);
    }
  }

  async function prepare(trigger: HTMLElement, reset: 'examples' | 'empty') {
    if (prepareLock.current || lockedWrites) return;
    prepareLock.current = true;
    setFeedback('');
    setError('');
    setPreparing(true);
    try {
      const plan = await model.prepareReset();
      setPending({ kind: 'reset', trigger, reset, plan });
    } catch (failure) {
      setError(mutationMessage(failure));
    } finally {
      prepareLock.current = false;
      setPreparing(false);
    }
  }

  async function apply() {
    if (!pending || pending.kind === 'entry') return;
    if (pending.kind === 'delete') {
      const result = await model.execute({ kind: 'delete', id: pending.entry.id });
      complete('Movimiento eliminado', result);
    } else {
      const result = await model.execute({
        kind: 'reset',
        input: { kind: pending.reset, ticket: pending.plan.ticket },
      });
      complete(
        pending.reset === 'empty' ? 'Historial vacío iniciado' : 'Datos de ejemplo restaurados',
        result,
      );
    }
  }

  function restoreButton() {
    return (
      <button
        className="button secondary"
        type="button"
        disabled={!history || busy || lockedWrites}
        onClick={(event) => void prepare(event.currentTarget, 'examples')}
      >
        <Icon name="restore" />
        Restaurar ejemplo
      </button>
    );
  }

  return (
    <>
      <a className="skip" href="#contenido">
        Saltar al contenido
      </a>
      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <Brand />
            <span className="demo">Modo demostración</span>
          </div>
          <nav className="navigation" aria-label="Vistas de Kaudal">
            {views.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={view === item.id ? 'page' : undefined}
                onClick={() => setView(item.id)}
              >
                <Icon name={item.icon} />
                {item.name}
              </button>
            ))}
          </nav>
          <div className="sidebar-tools">
            <SimulationPanel preferences={preferences} />
            {restoreButton()}
            <p>
              Moneda del historial <strong>USD</strong>
            </p>
          </div>
        </aside>
        <div className="workspace">
          <header className="workspace-header">
            <div className="header-brand">
              <Brand />
              <span className="demo">
                <span className="sr-only">Modo demostración</span>
                <span aria-hidden="true">Demo</span>
              </span>
            </div>
            <div className="heading">
              <h1 id="page-title" tabIndex={-1} ref={heading}>
                {view === 'summary' ? 'Resumen de caja' : 'Movimientos'}
              </h1>
              <p>
                {view === 'summary'
                  ? 'Claridad en cada movimiento.'
                  : 'Consulta y administra tu historial.'}
              </p>
            </div>
            <button
              className="button primary new-entry"
              type="button"
              disabled={!history || writing || lockedWrites}
              aria-disabled={openingEntry || undefined}
              aria-label={reviewing && pending?.kind === 'entry' ? 'Volver al borrador' : undefined}
              onClick={(event) => void openEntry(event.currentTarget)}
            >
              <Icon name="plus" />
              <span className="new-long">
                {reviewing && pending?.kind === 'entry' ? 'Volver al borrador' : 'Nuevo movimiento'}
              </span>
              <span className="new-short" aria-hidden="true">
                {reviewing && pending?.kind === 'entry' ? 'Borrador' : 'Nuevo'}
              </span>
            </button>
          </header>
          <main id="contenido" tabIndex={-1}>
            <div className="api-state">
              <p role="status" className="api-status">
                <span aria-hidden="true" />
                {transportStatus}
              </p>
              {history && !queryError && !needsReview && model.available && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || model.query.isFetching}
                  onClick={model.refresh}
                  aria-describedby="consultation-scope"
                >
                  Consultar historial
                </button>
              )}
            </div>
            {!needsReview && model.available && history && !queryError && (
              <p className="metric-note consultation-scope" id="consultation-scope">
                Consulta los datos de esta sesión. Recarga la página para ver cambios de otras
                pestañas.
              </p>
            )}
            {!model.available && (
              <section className="panel query-error" aria-label="Transporte local interrumpido">
                <p role="alert">
                  Se perdió el control del Service Worker. La vista puede estar desactualizada y las
                  escrituras están bloqueadas. Recarga Kaudal y revisa el historial antes de
                  escribir. La recarga descarta el borrador de esta sesión.
                </p>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => location.reload()}
                >
                  Recargar Kaudal
                </button>
              </section>
            )}
            {needsReview && (
              <section className="panel query-error" aria-label="Verificación del historial">
                <p role="alert">
                  {model.verification === 'uncertain'
                    ? 'Resultado sin confirmar. Se muestra la última vista conocida. Las escrituras están bloqueadas.'
                    : 'Historial verificado. Revisa los movimientos antes de volver a escribir.'}
                </p>
                {model.verification === 'review' && reviewing && pending?.kind === 'entry' && (
                  <>
                    <p>Si el movimiento aparece en el historial, descarta el borrador.</p>
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => {
                        setReviewing(false);
                        setPending(null);
                      }}
                    >
                      Descartar borrador
                    </button>
                  </>
                )}
                {model.available && model.verification === 'uncertain' && (
                  <button
                    className="button secondary"
                    type="button"
                    disabled={busy || model.query.isFetching}
                    onClick={model.refresh}
                  >
                    Consultar historial para recuperar
                  </button>
                )}
                {model.verification === 'review' && model.available && (
                  <button
                    className="button secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => (view === 'movements' ? model.acknowledge() : review())}
                  >
                    {view === 'movements' ? 'Ya revisé el historial' : 'Revisar historial'}
                  </button>
                )}
              </section>
            )}
            {runtime.transport === 'memory' && (
              <p className="transport-note" role="status">
                El navegador no pudo iniciar el Service Worker. La API simulada funciona en memoria
                y el historial guardado queda intacto.
              </p>
            )}
            {persistence !== 'saved' && (
              <section className="warning" aria-labelledby="warning-title">
                <Icon name="warning" />
                <div>
                  <h2 id="warning-title">
                    {persistence === 'conflict' ? 'Conflicto de historial' : 'Almacenamiento local'}
                  </h2>
                  <p role="alert">{warnings[persistence]}</p>
                  {(persistence === 'unreadable' || persistence === 'protected') && (
                    <div className="warning-actions">
                      <button
                        className="button secondary"
                        type="button"
                        disabled={busy || lockedWrites}
                        onClick={(event) => void prepare(event.currentTarget, 'examples')}
                      >
                        Restablecer con datos de ejemplo
                      </button>
                      <button
                        className="button secondary"
                        type="button"
                        disabled={busy || lockedWrites}
                        onClick={(event) => void prepare(event.currentTarget, 'empty')}
                      >
                        Iniciar historial vacío
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}
            {error && (
              <p className="feedback failure" role="alert">
                {error}
              </p>
            )}
            {queryError && model.available && !needsReview && (
              <section className="panel query-error" aria-label="Error al consultar">
                <p role="alert">{mutationMessage(queryError)}</p>
                <button
                  className="button secondary"
                  type="button"
                  disabled={busy || model.query.isFetching}
                  onClick={model.refresh}
                >
                  Reintentar consulta
                </button>
              </section>
            )}
            <p className="feedback" role="status">
              {feedback}
            </p>
            {!history && !queryError && <Skeleton summary={view === 'summary'} />}
            {history &&
              (view === 'summary' ? (
                <Summary
                  transactions={history.transactions}
                  now={clock()}
                  period={period}
                  onPeriod={setPeriod}
                  onHistory={() => setView('movements')}
                />
              ) : (
                <Movements
                  transactions={history.transactions}
                  now={clock()}
                  preferences={preferences}
                  removeDisabled={busy || lockedWrites}
                  reviewRequired={needsReview}
                  onRemove={(entry, trigger) => {
                    setFeedback('');
                    setPending({ kind: 'delete', trigger, entry });
                  }}
                />
              ))}
            <div className="mobile-tools">
              <SimulationPanel preferences={preferences} />
              {restoreButton()}
            </div>
          </main>
        </div>
      </div>

      {pending?.kind === 'entry' && (
        <pending.Panel
          trigger={pending.trigger}
          close={close}
          now={clock}
          active={!reviewing}
          writeBlocked={lockedWrites}
          onReview={needsReview ? review : undefined}
          add={(input) => model.execute({ kind: 'create', input })}
          onSuccess={(result) =>
            complete(
              result.persistence === 'saved' ? 'Movimiento guardado' : 'Movimiento registrado',
              result,
            )
          }
        />
      )}
      {pending?.kind === 'delete' && (
        <ConfirmDialog
          trigger={pending.trigger}
          close={close}
          writeBlocked={lockedWrites}
          onReview={needsReview ? review : undefined}
          title="¿Eliminar movimiento?"
          description={`Se quitará «${pending.entry.description}» del historial.`}
          label="Eliminar movimiento"
          apply={apply}
        />
      )}
      {pending?.kind === 'reset' && (
        <ConfirmDialog
          trigger={pending.trigger}
          close={close}
          writeBlocked={lockedWrites}
          onReview={needsReview ? review : undefined}
          apply={apply}
          title={
            pending.reset === 'empty' ? 'Iniciar historial vacío' : 'Restaurar datos de ejemplo'
          }
          description={
            pending.plan.mode === 'memory'
              ? 'El almacenamiento está bloqueado. Solo se sustituirá el historial temporal de esta sesión. Cualquier historial guardado seguirá intacto.'
              : 'Se sustituirá el historial guardado y cualquier historial temporal de esta sesión.'
          }
          label={
            pending.plan.mode === 'memory' ? 'Restablecer solo en memoria' : 'Confirmar reemplazo'
          }
        />
      )}
    </>
  );
}
