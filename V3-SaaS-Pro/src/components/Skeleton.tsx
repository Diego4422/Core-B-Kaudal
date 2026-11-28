export function Skeleton({ summary }: { summary: boolean }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {summary ? (
        <>
          <div className="summary-heading">
            <span className="placeholder skeleton-period" />
          </div>
          <div className="metrics">
            {['balance', 'income', 'expense'].map((key) => (
              <div key={key} className={`metric ${key === 'balance' ? 'balance' : ''}`}>
                <span className="placeholder skeleton-label" />
                <span className="placeholder skeleton-value" />
                <span className="placeholder skeleton-note" />
              </div>
            ))}
          </div>
          <div className="charts">
            {['flow', 'spend'].map((key) => (
              <div key={key} className="panel skeleton-chart">
                <span className="placeholder skeleton-label" />
                <span className="placeholder skeleton-plot" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="panel skeleton-chart">
          <span className="placeholder skeleton-label" />
          <span className="placeholder skeleton-plot" />
        </div>
      )}
      <div className="panel skeleton-recent">
        <span className="placeholder skeleton-label" />
        <span className="placeholder skeleton-plot" />
      </div>
    </div>
  );
}
