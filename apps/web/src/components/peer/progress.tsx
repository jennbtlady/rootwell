const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/**
 * Raised so far, toward a goal when there is one. The words carry the numbers; the bar is a
 * picture of them, hidden from screen readers so nothing is read twice.
 */
export function Progress({ raised, goal, donors }: { raised: number; goal: number | null; donors?: number }) {
  const pct = goal && goal > 0 ? Math.min(100, Math.round((Math.max(0, raised) / goal) * 100)) : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-40 leading-6">
        <span className="text-60 font-semibold">{usd(Math.max(0, raised))}</span> raised
        {goal ? <> of {usd(goal)}</> : null}
        {donors != null ? <span className="text-text-weak"> from {donors === 1 ? "1 donor" : `${donors} donors`}</span> : null}
      </p>
      {pct != null && (
        <div aria-hidden="true" className="h-3 w-full overflow-hidden rounded-pill bg-background-strong">
          <div className="h-full rounded-pill bg-background-primary" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export { usd };
