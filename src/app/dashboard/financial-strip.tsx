"use client";

import Link from "next/link";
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
  placed: "Revenue Placed",
  billed: "Revenue Billed",
  collected: "Cash Collected",
  outstanding: "Outstanding",
} as const;

// Billing Tower summary strip: Placed / Billed / Collected / Outstanding and
// Goal Progress. Five across at xl; below that the four money figures share
// a row and Goal Progress drops to its own full-width row.
//
// The period selector refetches through a server action rather than
// filtering what was sent at first paint. Initial values arrive as props so
// the first render needs no client fetch.
//
//   Placed      - fees on deals closed in the period.
//   Billed      - fees that booked in the period, by the candidate's start
//                 date (or an installment's own day), less refunds.
//   Collected   - cash that arrived in the period, whichever period it was
//                 billed in, less refunds. So Billed is NOT Collected plus
//                 Outstanding.
//   Outstanding - the unpaid part of Billed.
//   Goal        - Placed against the target set on the Goals tab.
//
// The same three measures, from the same functions, feed Goals, Metrics,
// Placements, Invoices and Wilson.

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
  // against a fixed target, so its rows ARE the Placed rows.
  const [drilldown, setDrilldown] = useState<keyof typeof DRILLDOWN_TITLE | null>(null);

  // The number reads the REAL percentage (114% when the quarter beats its
  // goal, Andrew 2026-09-25); only the bar's fill is capped at full.
  const goalPct = Math.max(0, data.goalPct);
  const placedMeta =
    data.placedCount > 0
      ? `${data.placedCount} placement${data.placedCount === 1 ? "" : "s"}`
      : "No placements yet";
  const billedMeta =
    data.billedCount > 0
      ? `${data.billedCount} billed, by start date`
      : "Nothing billed yet";
  const collectedMeta =
    data.collectedCount > 0
      ? `${data.collectedCount} payment${data.collectedCount === 1 ? "" : "s"} received`
      : "Nothing collected yet";
  const outstandingMeta =
    data.outstandingCount > 0
      ? `${data.outstandingCount} open invoice${data.outstandingCount === 1 ? "" : "s"}`
      : "No open invoices";
  // Positive = still to go, negative = over the goal. GoalStat words it.
  const remainingUsd = (data.goalUsd ?? 0) - data.placedUsd;

  function onPeriodChange(next: TimeRangeSelection) {
    setSelection(next);
    // Server action returns the full Billing Tower payload for the
    // selected window. useTransition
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
          "mt-2.5 grid grid-cols-2 items-center gap-5 transition-opacity sm:grid-cols-4 sm:gap-4 xl:grid-cols-[1fr_1fr_1fr_1fr_1.5fr] xl:gap-5",
          pending && "opacity-60",
        )}
      >
        <Stat
          label="Placed"
          value={formatUsdExact(data.placedUsd)}
          meta={placedMeta}
          onDrill={() => setDrilldown("placed")}
        />
        <Stat
          label="Billed"
          value={formatUsdExact(data.billedUsd)}
          meta={billedMeta}
          dim={data.billedUsd === 0}
          divider
          onDrill={() => setDrilldown("billed")}
        />
        <Stat
          label="Collected"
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
        divider && "sm:border-l-2 sm:border-court-border-soft sm:pl-4",
        // Affordance is a color shift on the number, not a padded hover
        // block: the stats sit in a fixed grid with a left-edge divider on
        // every figure after the first, so any margin/padding change would slide that rule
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
          // Exact dollars are long ($1,250,000). The number steps down
          // where four figures share the row at their tightest, so a
          // seven-figure annual total can't run under the divider.
          "mt-0.5 font-serif text-[26px] font-bold leading-none tracking-[-0.02em] tabular-nums transition-colors sm:text-[20px] lg:text-[26px]",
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
  goalUsd: number | null;
  goalPeriodLabel: string;
  pct: number;
  remainingUsd: number;
}) {
  if (!goalUsd) {
    // Lifetime has no goal by design; a quarter or year has none until one
    // is set. Either way say so instead of showing 0% of $0.
    const lifetime = goalPeriodLabel === "Lifetime";
    return (
      <div className="col-span-2 flex min-w-0 flex-col sm:col-span-4 sm:border-t-2 sm:border-court-border-soft sm:pt-4 xl:col-span-1 xl:border-l-2 xl:border-t-0 xl:pl-6 xl:pt-0">
        <div className="text-[10px] font-extrabold uppercase tracking-wide text-court-brand-dark">
          Goal Progress · {goalPeriodLabel}
        </div>
        <div className="mt-0.5 font-serif text-[20px] font-bold leading-tight tracking-[-0.01em] text-court-fg-dim">
          {lifetime ? "No goal for this window" : "No goal set"}
        </div>
        <div className="mt-1 text-[11.5px] text-court-fg-muted">
          {lifetime ? (
            "Pick a quarter or year to see pace to goal."
          ) : (
            <Link
              href="/dashboard?tab=goals"
              className="font-semibold text-court-brand hover:underline"
            >
              Set one on the Goals tab
            </Link>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="col-span-2 flex min-w-0 flex-col sm:col-span-4 sm:border-t-2 sm:border-court-border-soft sm:pt-4 xl:col-span-1 xl:border-l-2 xl:border-t-0 xl:pl-6 xl:pt-0">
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
