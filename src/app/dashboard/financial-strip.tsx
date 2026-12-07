"use client";

import { useState, useTransition } from "react";

import {
  getBillingTowerData,
  type BillingTowerData,
} from "@/app/dashboard/billing-tower-actions";
import { BillingDetailDialog } from "@/app/dashboard/billing-detail-dialog";
import { TimeRangeDropdown } from "@/components/ui/time-range-selector";
import { encodeTimeRange, timeRange, type PeriodJumpOption } from "@/lib/time-range";
import type { TimeRangeSelection } from "@/lib/time-range";
import { formatUsdExact } from "@/lib/money";
import { cn } from "@/lib/utils";

// Billing Tower window options, grouped the same way as the activity
// pager's Jump list (Quarters / Years / All time) and listed in
// chronological order, so the two selectors read as one system. Starts
// from every quarter and year that carries billing (past or scheduled),
// then guarantees the previous, current and next quarter plus YTD are
// present even when nothing is booked there, because the tower is where
// the recruiter peeks ahead at next quarter's scheduled billing. The
// earlier version put four relative quick picks ("Next Quarter",
// "Annual / YTD") above a de-duplicated remainder, which left gaps like
// Q2 2026 / Q2 2027 / 2027 with no Q3 or Q4 in sight (Andrew, 2026-12-07).
// Quarters and years keep their goal math; Lifetime has no goal.
const BILLING_TOWER_OPTIONS = (
  periodOptions: ReadonlyArray<PeriodJumpOption>,
): ReadonlyArray<PeriodJumpOption> => {
  const byKey = new Map<string, PeriodJumpOption>();
  for (const o of periodOptions) byKey.set(encodeTimeRange(o.selection), o);
  const ensure = (selection: TimeRangeSelection, group: PeriodJumpOption["group"]) => {
    const key = encodeTimeRange(selection);
    if (!byKey.has(key)) byKey.set(key, { selection, label: timeRange(selection).label, group });
  };
  ensure({ grain: "QUARTER", offset: -1 }, "quarter");
  ensure({ grain: "QUARTER", offset: 0 }, "quarter");
  ensure({ grain: "QUARTER", offset: 1 }, "quarter");
  ensure({ grain: "YEAR", offset: 0 }, "year");
  ensure({ grain: "ALL", offset: 0 }, "all");
  // Chronological inside each group; the dropdown renders the groups in
  // its fixed Quarters / Years / All time order.
  // Array.from, not a spread: tsconfig targets ES5 so a MapIterator spread
  // fails the production build (ACE_RULES, verification gate).
  return Array.from(byKey.values()).sort((a, b) => a.selection.offset - b.selection.offset);
};

// Popup heading per drillable number. Matches the tile labels exactly.
const DRILLDOWN_TITLE = {
  revenue: "Revenue Billed",
  collected: "Cash Collected",
  outstanding: "Outstanding",
} as const;

// Billing Tower summary strip. One big-panel card with a header row
// ("Billing Tower" eyebrow + period selector) and a metrics row
// underneath: Revenue Billed / Cash Collected / Outstanding / Goal
// Progress. Four across at xl; below that the three money figures share
// a row and Goal Progress drops to its own full-width row.
//
// Period selector drives a server-action refetch — picking Next
// Quarter pulls Q3's revenue + outstanding + goal progress through the
// shared billing-events helper, not a client-side filter on whatever
// data was sent at first paint. Initial values arrive as props so the
// first render is server-rendered (no client fetch waterfall) and only
// the dropdown changes trigger an action.
//
// Semantics (matching getBillingTowerData / getBillingSummaryForRange):
//   Revenue     - every event booked in the selected period (bookedAt:
//                 the placement's start date, or an installment's day of
//                 its schedule), whatever the client's payment terms do to
//                 the due date. "Booked placement revenue" - paid + unpaid
//                 both count.
//   Collected   - the paid subset of Revenue, same window and same
//                 bucketing. Revenue = Collected + Outstanding, always.
//   Outstanding — the unpaid subset of Revenue. Period-bounded, so
//                 selecting Next Quarter shows the next-quarter
//                 outstanding only.
//   Goal        — % of revenue against the period's dollar target.
//                 Quarters: quarterly goal. Annual / YTD: annual goal.

export function FinancialStrip({
  initial,
  periodOptions = [],
}: {
  initial: BillingTowerData;
  periodOptions?: ReadonlyArray<PeriodJumpOption>;
}) {
  const [selection, setSelection] = useState<TimeRangeSelection>({
    grain: "QUARTER",
    offset: 0,
  });
  const [data, setData] = useState<BillingTowerData>(initial);
  const [pending, startTransition] = useTransition();
  // Which tower number is drilled into, if any. Mirrors the KPI-tile
  // pattern in clubhouse-kpi-grid.tsx — click the number, get the rows
  // behind it. Goal Progress is not drillable: it is a ratio of Revenue
  // against a fixed target, so its rows ARE the Revenue rows.
  const [drilldown, setDrilldown] = useState<keyof typeof DRILLDOWN_TITLE | null>(null);

  // The number reads the REAL percentage (114% when the quarter beats its
  // goal, Andrew 2026-09-25); only the bar's fill is capped at full.
  const goalPct = Math.max(0, data.goalPct);
  const revenueMeta =
    data.revenueCount > 0
      ? `${data.revenueCount} placement${data.revenueCount === 1 ? "" : "s"}`
      : "No placements yet";
  const collectedMeta =
    data.collectedCount > 0
      ? `${data.collectedCount} paid invoice${data.collectedCount === 1 ? "" : "s"}`
      : "Nothing collected yet";
  const outstandingMeta =
    data.outstandingCount > 0
      ? `${data.outstandingCount} open invoice${data.outstandingCount === 1 ? "" : "s"}`
      : "No open invoices";
  // Positive = still to go, negative = over the goal. GoalStat words it.
  const remainingUsd = data.goalUsd - data.revenueUsd;

  function onPeriodChange(next: TimeRangeSelection) {
    setSelection(next);
    // Server action returns the full Billing Tower payload for the
    // selected window — Revenue, Outstanding, Goal, label. useTransition
    // keeps the previous tile values visible (with opacity-60) while
    // the fetch is in flight so the UI doesn't blink to zeros.
    startTransition(async () => {
      const fresh = await getBillingTowerData(next);
      setData(fresh);
    });
  }

  return (
    <section className="rounded-3xl bg-court-surface p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_20px_rgba(0,0,0,0.08)]">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-court-fg-muted">
          Billing Tower
        </div>
        <TimeRangeDropdown
          ariaLabel="Billing Tower period"
          value={selection}
          options={BILLING_TOWER_OPTIONS(periodOptions)}
          onChange={onPeriodChange}
          disabled={pending}
        />
      </div>
      <div
        className={cn(
          "mt-2.5 grid grid-cols-1 items-center gap-5 transition-opacity sm:grid-cols-3 sm:gap-7 xl:grid-cols-[1fr_1fr_1fr_1.4fr]",
          pending && "opacity-60",
        )}
      >
        <Stat
          label="Revenue Billed"
          value={formatUsdExact(data.revenueUsd)}
          meta={revenueMeta}
          onDrill={() => setDrilldown("revenue")}
        />
        <Stat
          label="Cash Collected"
          value={formatUsdExact(data.collectedUsd)}
          meta={collectedMeta}
          divider
          onDrill={() => setDrilldown("collected")}
        />
        <Stat
          label="Outstanding"
          value={formatUsdExact(data.outstandingUsd)}
          meta={outstandingMeta}
          dim={data.outstandingUsd === 0}
          divider
          onDrill={() => setDrilldown("outstanding")}
        />
        <GoalStat
          goalUsd={data.goalUsd}
          goalPeriodLabel={data.goalPeriodLabel}
          pct={goalPct}
          remainingUsd={remainingUsd}
        />
      </div>

      {drilldown && (
        <BillingDetailDialog
          kind={drilldown}
          title={DRILLDOWN_TITLE[drilldown]}
          // Opens on the window the tower is currently showing, so the
          // popup total reconciles to the number that was clicked.
          defaultSelection={selection}
          onClose={() => setDrilldown(null)}
        />
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  meta,
  dim,
  divider,
  onDrill,
}: {
  label: string;
  value: string;
  meta: string;
  dim?: boolean;
  divider?: boolean;
  // When set the whole stat becomes a drill-down trigger. role="button" on
  // a div rather than a real button element: same pattern the KPI tiles use
  // in clubhouse-kpi-grid.tsx, and it keeps the 32px serif number from
  // inheriting button typography.
  onDrill?: () => void;
}) {
  return (
    <div
      {...(onDrill
        ? {
            role: "button" as const,
            tabIndex: 0,
            "aria-label": `${label} details`,
            onClick: onDrill,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onDrill();
              }
            },
          }
        : {})}
      className={cn(
        "flex min-w-0 flex-col",
        divider && "sm:border-l-2 sm:border-court-border-soft sm:pl-5",
        // Affordance is a color shift on the number, not a padded hover
        // block: the stats sit in a fixed grid with a left-edge divider on
        // Collected and Outstanding, so any margin/padding change would slide that rule
        // and the number out of their designed positions.
        onDrill &&
          "group cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-court-brand/40",
      )}
    >
      <div className="text-[10px] font-extrabold uppercase tracking-wide text-court-fg-muted">
        {label}
      </div>
      <div
        className={cn(
          // Exact dollars are longer than the old compact form
          // ($1,250,000 vs $1.25M). From sm to lg the three money figures
          // share a row beside the sidebar at their tightest; the number
          // steps down there so a seven-figure annual total can't run
          // under the divider.
          "mt-0.5 font-serif text-[32px] font-bold leading-none tracking-[-0.02em] tabular-nums transition-colors sm:text-[26px] lg:text-[32px]",
          dim ? "text-court-fg-dim" : "text-court-fg",
          onDrill && "group-hover:text-court-brand-dark",
        )}
      >
        {value}
      </div>
      <div
        className={cn(
          "mt-1 text-[11px] text-court-fg-dim transition-colors",
          onDrill && "group-hover:text-court-fg-muted",
        )}
      >
        {meta}
      </div>
    </div>
  );
}

function GoalStat({
  goalUsd,
  goalPeriodLabel,
  pct,
  remainingUsd,
}: {
  goalUsd: number;
  goalPeriodLabel: string;
  pct: number;
  remainingUsd: number;
}) {
  if (goalUsd <= 0) {
    // Lifetime (or any window without a dollar target): there is nothing
    // to pace against, so say so instead of showing 0% of $0.
    return (
      <div className="flex min-w-0 flex-col sm:col-span-3 sm:border-t-2 sm:border-court-border-soft sm:pt-4 xl:col-span-1 xl:border-l-2 xl:border-t-0 xl:pl-6 xl:pt-0">
        <div className="text-[10px] font-extrabold uppercase tracking-wide text-court-brand-dark">
          Goal Progress · {goalPeriodLabel}
        </div>
        <div className="mt-0.5 font-serif text-[20px] font-bold leading-tight tracking-[-0.01em] text-court-fg-dim">
          No goal for this window
        </div>
        <div className="mt-1 text-[11.5px] text-court-fg-muted">
          Pick a quarter or year to see pace to goal.
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col sm:col-span-3 sm:border-t-2 sm:border-court-border-soft sm:pt-4 xl:col-span-1 xl:border-l-2 xl:border-t-0 xl:pl-6 xl:pt-0">
      <div className="text-[10px] font-extrabold uppercase tracking-wide text-court-brand-dark">
        Goal Progress · {formatUsdExact(goalUsd)} {goalPeriodLabel}
      </div>
      <div className="mt-0.5 flex items-baseline gap-2.5 font-serif text-[32px] font-bold leading-none tracking-[-0.02em] tabular-nums text-court-fg">
        {Math.round(pct)}%
        <span className="text-[11.5px] font-semibold tracking-normal text-court-fg-muted">
          {remainingUsd > 0
            ? `· ${formatUsdExact(remainingUsd)} to go`
            : remainingUsd < 0
              ? `· ${formatUsdExact(-remainingUsd)} over`
              : "· goal met"}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-court-surface-subtle">
        <div
          className="h-full rounded-full transition-[width]"
          style={{
            width: `${Math.min(100, pct)}%`,
            background:
              "linear-gradient(90deg, rgb(var(--court-brand) / 0.85), rgb(var(--court-brand)))",
            boxShadow: "0 0 8px rgb(var(--court-brand) / 0.4)",
          }}
        />
      </div>
    </div>
  );
}
