import { useEffect, useRef, useState } from 'react';
import { Brand, Icon } from './components/Icon';
import { ConfirmDialog, EntryDialog } from './components/Dialogs';
import { Movements } from './components/Transactions';
import { Summary } from './components/Summary';
import { useTransactions } from './hooks/useTransactions';
import { conflictMessage, StorageManager } from './storage/StorageManager';
import type { Persistence } from './storage/StorageManager';
import type { Period } from './reporting';
import type { ResetPlan } from './state';
import type { Transaction } from './schemas/transaction.schema';

type View = 'summary' | 'movements';
type Pending =
  | { kind: 'entry'; trigger: HTMLElement }
  | { kind: 'delete'; trigger: HTMLElement; entry: Transaction }
  | { kind: 'reset'; trigger: HTMLElement; reset: 'examples' | 'empty'; plan: ResetPlan };

const views = [
  { id: 'summary', name: 'Resumen', icon: 'dashboard' },
  { id: 'movements', name: 'Movimientos', icon: 'history' },
] as const;

const warnings: Record<Exclude<Persistence, 'saved'>, string> = {
  conflict: conflictMessage,
  protected:
    'Se detectaron datos dañados o incompatibles. El original permanece protegido y los cambios quedan en memoria hasta que confirmes su sustitución.',
  unreadable:
    'No se pudo leer el historial guardado. Kaudal protege el original y mantiene los cambios en memoria.',
  temporary:
    'Los cambios de esta sesión se mantienen en memoria. El historial del dispositivo no está actualizado.',
};
const systemClock = () => new Date();

export function App({
  createStorage,
  clock = systemClock,
  identify,
}: {
  createStorage?: () => StorageManager;
  clock?: () => Date;
  identify?: () => string;
} = {}) {
  const model = useTransactions(createStorage, clock, identify);
  const [view, setView] = useState<View>('summary');
  const [period, setPeriod] = useState<Period>('all');
  const [pending, setPending] = useState<Pending | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousView = useRef(view);
  const snapshot = model.snapshot;
  const persistence = model.conflict ? 'conflict' : (snapshot?.persistence ?? 'saved');

  useEffect(() => {
    if (previousView.current !== view) heading.current?.focus();
    previousView.current = view;
  }, [view]);

  function close() {
    setPending(null);
  }

  function complete(message: string) {
    setError('');
    setFeedback(message);
    close();
  }

  function prepare(trigger: HTMLElement, reset: 'examples' | 'empty') {
    setFeedback('');
    setError('');
    const result = model.prepareReset();
    if (result.ok) setPending({ kind: 'reset', trigger, reset, plan: result.data });
    else setError(result.error.message);
  }

  function apply() {
    if (!pending || pending.kind === 'entry') return;
    const result =
      pending.kind === 'delete'
        ? model.remove(pending.entry.id)
        : model.reset(pending.reset, pending.plan);
    if (!result.ok) return result.error.message;
    const label =
      pending.kind === 'delete'
        ? 'Movimiento eliminado'
        : pending.reset === 'empty'
          ? 'Historial vacío iniciado'
          : 'Datos de ejemplo restaurados';
    complete(
      result.data === 'saved'
        ? `${label}.`
        : `${label} solo en memoria. El historial guardado se conservó.`,
    );
  }

  const resetTitle =
    pending?.kind === 'reset' && pending.reset === 'empty'
      ? 'Iniciar historial vacío'
      : 'Restaurar datos de ejemplo';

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
            <button
              className="button secondary"
              type="button"
              disabled={!snapshot}
              onClick={(event) => prepare(event.currentTarget, 'examples')}
            >
              <Icon name="restore" />
              Restaurar ejemplo
            </button>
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
              disabled={!snapshot}
              onClick={(event) => {
                setFeedback('');
                setPending({ kind: 'entry', trigger: event.currentTarget });
              }}
            >
              <Icon name="plus" />
              <span className="new-long">Nuevo movimiento</span>
              <span className="new-short" aria-hidden="true">
                Nuevo
              </span>
            </button>
          </header>
          <main id="contenido" tabIndex={-1}>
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
                        onClick={(event) => prepare(event.currentTarget, 'examples')}
                      >
                        Restablecer con datos de ejemplo
                      </button>
                      <button
                        className="button secondary"
                        type="button"
                        onClick={(event) => prepare(event.currentTarget, 'empty')}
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
            <p className="feedback" role="status">
              {feedback}
            </p>
            {snapshot &&
              (view === 'summary' ? (
                <Summary
                  transactions={snapshot.transactions}
                  now={clock()}
                  period={period}
                  onPeriod={setPeriod}
                  onHistory={() => setView('movements')}
                />
              ) : (
                <Movements
                  transactions={snapshot.transactions}
                  now={clock()}
                  onRemove={(entry, trigger) => {
                    setFeedback('');
                    setPending({ kind: 'delete', trigger, entry });
                  }}
                />
              ))}
            <div className="mobile-tools">
              <button
                className="button secondary"
                type="button"
                disabled={!snapshot}
                onClick={(event) => prepare(event.currentTarget, 'examples')}
              >
                <Icon name="restore" />
                Restaurar ejemplo
              </button>
            </div>
          </main>
        </div>
      </div>

      {pending?.kind === 'entry' && (
        <EntryDialog
          trigger={pending.trigger}
          close={close}
          add={model.add}
          onSuccess={complete}
          now={clock}
        />
      )}
      {pending?.kind === 'delete' && (
        <ConfirmDialog
          trigger={pending.trigger}
          close={close}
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
          title={resetTitle}
          description={
            pending.plan.mode === 'memory'
              ? 'El almacenamiento está bloqueado. Solo se sustituirá el historial temporal de esta sesión. Cualquier historial guardado seguirá intacto.'
              : 'Se sustituirá el historial guardado y cualquier historial temporal de esta sesión.'
          }
          label={
            pending.plan.mode === 'memory' ? 'Restablecer solo en memoria' : 'Confirmar reemplazo'
          }
          apply={apply}
        />
      )}
    </>
  );
}
