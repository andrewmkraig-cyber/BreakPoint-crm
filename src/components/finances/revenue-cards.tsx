import type React from "react";
import { BreakdownViewSwitch } from "@/components/charts/breakdown-view-switch";
import { SharePie, type PieSlice } from "@/components/charts/share-pie";
import { RevenuePaceChart } from "@/components/charts/revenue-pace-chart";
import { getCurrentOrg } from "@/lib/auth/getCurrentOrg";
import {
  DEFAULT_TIME_RANGE,
  type TimeRangeSelection,
} from "@/lib/time-range";
import { goalsPeriod } from "@/app/dashboard/goals-period";
import { billingDayMarker } from "@/lib/billing-events";
import { getClientLeaderboard } from "@/lib/goals/client-leaderboard";
import { listPlacedDeals, type PlacedDeal } from "@/lib/goals/metrics";
import { getRevenueTarget } from "@/lib/goals/revenue-target";

// The three Revenue cards (By client / Average deal size / Trend) lifted out of
// the deleted "Revenue & Profitability" Finances tab and mounted above
// the Placements map. Honors the same period selection the Placements tab uses.

const USD_NO_CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function formatUsd(n: number): string {
  return USD_NO_CENTS.format(Math.round(n));
}

const MONTH_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type ClientRow = {
  id: string;
  name: string;
  revenueUsd: number;
  placements: number;
};
type DealSizeRow = {
  id: string;
  name: string;
  detail: string;
  revenueUsd: number;
};

// Every card here reads PLACED revenue - deals closed in the window - from
// the goals engine, so the client totals, the average and the trend add up
// to the same figure the Clubhouse and Goals pace on. They used to mix
// invoices sent, invoices paid and uninvoiced fees into a number no other
// screen showed.

// One row per deal with a fee, largest first, with the period average across
// every one of them, not just the top six. Free replacements and deals with
// no fee entered yet are left out so they cannot drag the average down.
function buildDealSize(deals: PlacedDeal[]) {
  const rows: DealSizeRow[] = deals
    .filter((d) => (d.amount ?? 0) > 0)
    .map((d) => ({
      id: d.id,
      name: d.candidateName || d.clientName || "Unknown",
      detail: [d.clientName, d.role].filter(Boolean).join(" · "),
      revenueUsd: d.amount ?? 0,
    }))
    .sort((a, b) => b.revenueUsd - a.revenueUsd);
  const totalUsd = rows.reduce((s, r) => s + r.revenueUsd, 0);
  return {
    top: rows.slice(0, 6),
    averageDealUsd: rows.length > 0 ? totalUsd / rows.length : 0,
    totalDeals: rows.length,
    maxUsd: rows[0]?.revenueUsd ?? 0,
  };
}

// Average deal size on its own, for the Metrics tab. Same window, same
// sources and same math as the card inside RevenueCards on Placements.
export async function AverageDealSizePanel({
  selection = DEFAULT_TIME_RANGE,
}: {
  selection?: TimeRangeSelection;
} = {}) {
  const org = await getCurrentOrg();
  const { rangeStart, rangeEnd } = goalsPeriod(selection);
  const deal = buildDealSize(
    await listPlacedDeals(org.id, rangeStart, rangeEnd, null),
  );
  return (
    <AverageDealSizeCard
      rows={deal.top}
      averageDealUsd={deal.averageDealUsd}
      totalDeals={deal.totalDeals}
      maxUsd={deal.maxUsd}
    />
  );
}

export async function RevenueCards({
  selection = DEFAULT_TIME_RANGE,
}: {
  selection?: TimeRangeSelection;
} = {}) {
  const org = await getCurrentOrg();
  const now = new Date();
  const year = now.getFullYear();
  const { rangeStart, rangeEnd, label: periodLabel } = goalsPeriod(selection, now);

  // Current calendar quarter bounds — for the Trend card. Months are
  // 0-indexed (April = 3, June = 5), so qStartMonth jumps in steps of 3.
  const currentMonth = now.getMonth();
  const currentQuarterIndex = Math.floor(currentMonth / 3);
  const qStartMonth = currentQuarterIndex * 3;
  const qStart = new Date(year, qStartMonth, 1);
  const qEnd = new Date(year, qStartMonth + 3, 1);

  // The Trend card always shows the current quarter, whatever period the
  // page is on, so it loads its own window.
  const quarter = goalsPeriod({ grain: "QUARTER", offset: 0 }, now);
  const [leaderboard, periodDeals, quarterDeals, quarterGoalUsd] = await Promise.all([
    getClientLeaderboard({ organizationId: org.id, rangeStart, rangeEnd }),
    listPlacedDeals(org.id, rangeStart, rangeEnd, null),
    listPlacedDeals(org.id, quarter.rangeStart, quarter.rangeEnd, null),
    getRevenueTarget(org.id, "QUARTERLY", quarter.rangeStart),
  ]);

  const byClientAll: ClientRow[] = leaderboard
    .filter((r) => r.revenueEarned > 0)
    .map((r) => ({
      id: r.clientId,
      name: r.name,
      revenueUsd: r.revenueEarned,
      placements: r.placements,
    }))
    .sort((a, b) => b.revenueUsd - a.revenueUsd);
  const totalPlacements = leaderboard.reduce((s, r) => s + r.placements, 0);
  const byClientTotalUsd = byClientAll.reduce((s, r) => s + r.revenueUsd, 0);
  const byClientTop = byClientAll.slice(0, 6);
  const byClientOthers = byClientAll.slice(6);
  const byClientOthersUsd = byClientOthers.reduce((s, r) => s + r.revenueUsd, 0);
  const byClientMaxUsd = byClientTop[0]?.revenueUsd ?? 0;

  // Average deal size: one row per placement/deal, sorted largest to smallest.
  const dealSize = buildDealSize(periodDeals);

  // Trend card: revenue per month inside the current calendar quarter.
  const quarterMonths = [qStartMonth, qStartMonth + 1, qStartMonth + 2];
  const monthlyRevenue = new Map<number, number>();
  quarterMonths.forEach((m) => monthlyRevenue.set(m, 0));
  for (const d of quarterDeals) {
    const m = new Date(billingDayMarker(d.placedAt)).getUTCMonth();
    monthlyRevenue.set(m, (monthlyRevenue.get(m) ?? 0) + (d.amount ?? 0));
  }
  const quarterRevenueUsd = quarterMonths.reduce(
    (s, m) => s + (monthlyRevenue.get(m) ?? 0),
    0,
  );
  const maxMonthUsd = Math.max(
    1,
    ...quarterMonths.map((m) => monthlyRevenue.get(m) ?? 0),
  );

  // Linear pacing forecast across the quarter — projects current actuals
  // out to a full-quarter total based on days elapsed.
  const dayMs = 24 * 60 * 60 * 1000;
  const daysElapsedInQuarter = Math.max(
    1,
    Math.floor((now.getTime() - qStart.getTime()) / dayMs) + 1,
  );
  const daysInQuarter = Math.round((qEnd.getTime() - qStart.getTime()) / dayMs);
  const forecastQuarterUsd =
    quarterRevenueUsd > 0
      ? (quarterRevenueUsd / daysElapsedInQuarter) * daysInQuarter
      : 0;

  const quarterLabel = `Q${currentQuarterIndex + 1} ${year}`;

  // Cumulative revenue by day of the quarter, for the pace chart. Same
  // events as the monthly bars, bucketed by day instead of month.
  const dailyUsd = new Array<number>(daysInQuarter).fill(0);
  const dayOf = (d: Date) => Math.floor((d.getTime() - qStart.getTime()) / dayMs);
  for (const d of quarterDeals) {
    const i = Math.min(daysInQuarter - 1, Math.max(0, dayOf(new Date(billingDayMarker(d.placedAt)))));
    dailyUsd[i] += d.amount ?? 0;
  }
  const cumulative: number[] = [];
  let running = 0;
  for (let i = 0; i < Math.min(daysElapsedInQuarter, daysInQuarter); i++) {
    running += dailyUsd[i];
    cumulative.push(running);
  }
  const monthTicks = quarterMonths.map((m) => ({
    day: dayOf(new Date(year, m, 1)),
    label: MONTH_FULL[m].slice(0, 3),
  }));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <h3 className="font-serif text-xl font-extrabold tracking-tight text-court-fg sm:text-2xl">
          Revenue
        </h3>
        <p className="text-xs text-court-fg-muted">{periodLabel}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <ByClientCard
          rows={byClientTop}
          othersCount={byClientOthers.length}
          othersUsd={byClientOthersUsd}
          totalUsd={byClientTotalUsd}
          maxUsd={byClientMaxUsd}
          totalPlacements={totalPlacements}
        />
        <AverageDealSizeCard
          rows={dealSize.top}
          averageDealUsd={dealSize.averageDealUsd}
          totalDeals={dealSize.totalDeals}
          maxUsd={dealSize.maxUsd}
        />
        <TrendCard
          quarterLabel={quarterLabel}
          quarterMonths={quarterMonths}
          currentMonth={currentMonth}
          monthlyRevenue={monthlyRevenue}
          maxMonthUsd={maxMonthUsd}
          quarterRevenueUsd={quarterRevenueUsd}
          goalUsd={quarterGoalUsd}
          forecastQuarterUsd={forecastQuarterUsd}
          daysInQuarter={daysInQuarter}
          daysElapsedInQuarter={daysElapsedInQuarter}
          cumulative={cumulative}
          monthTicks={monthTicks}
        />
      </div>
    </section>
  );
}

function ByClientCard({
  rows,
  othersCount,
  othersUsd,
  totalUsd,
  maxUsd,
  totalPlacements,
}: {
  rows: ClientRow[];
  othersCount: number;
  othersUsd: number;
  totalUsd: number;
  maxUsd: number;
  totalPlacements: number;
}) {
  const subline = `Placed revenue · ${totalPlacements} placement${
    totalPlacements === 1 ? "" : "s"
  }`;
  if (rows.length === 0) {
    return (
      <Panel title="By client" subline={subline}>
        <EmptyBlock>No placements with a fee in this period yet.</EmptyBlock>
      </Panel>
    );
  }
  // Pie: five named clients plus one "All others" slice that absorbs the
  // sixth-and-beyond, so the chart never needs a seventh hue and its
  // "others" figure matches the list's when the list has six or fewer.
  const PIE_NAMED = 5;
  const named = rows.slice(0, PIE_NAMED);
  const folded = rows.slice(PIE_NAMED);
  const foldedUsd = folded.reduce((s, r) => s + r.revenueUsd, 0);
  const foldedCount = folded.length + othersCount;
  const slices: PieSlice[] = named.map((r) => ({
    key: r.id,
    label: r.name,
    value: r.revenueUsd,
    count: r.placements,
  }));
  if (foldedCount > 0) {
    slices.push({
      key: "__others",
      label: `All others (${foldedCount})`,
      value: foldedUsd + othersUsd,
    });
  }
  return (
    <div className={PANEL_CLASS}>
      <BreakdownViewSwitch
        storageKey="placements.by-client"
        ariaLabel="By client"
        bodyClassName="mt-3"
        title={
          <>
            <p className="font-serif text-base font-bold tracking-tight text-court-fg sm:text-lg">
              By client
            </p>
            <p className="mt-0.5 text-xs text-court-fg-muted">{subline}</p>
          </>
        }
        list={
          <ul className="space-y-1">
            {rows.map((r) => (
              <BarRow
                key={r.id}
                name={r.name}
                count={r.placements}
                revenueUsd={r.revenueUsd}
                pctOfTotal={totalUsd > 0 ? (r.revenueUsd / totalUsd) * 100 : 0}
                pctOfMax={maxUsd > 0 ? (r.revenueUsd / maxUsd) * 100 : 0}
              />
            ))}
            {othersCount > 0 && (
              <OthersRow count={othersCount} revenueUsd={othersUsd} totalUsd={totalUsd} />
            )}
          </ul>
        }
        pie={
          <SharePie
            slices={slices}
            valueKind="money"
            ariaLabel="Revenue share by client"
            centerLabel="Revenue"
          />
        }
      />
    </div>
  );
}

function AverageDealSizeCard({
  rows,
  averageDealUsd,
  totalDeals,
  maxUsd,
}: {
  rows: DealSizeRow[];
  averageDealUsd: number;
  totalDeals: number;
  maxUsd: number;
}) {
  const dealsLabel = `${totalDeals} deal${totalDeals === 1 ? "" : "s"} this period`;
  return (
    <div className={PANEL_CLASS}>
      {/* Header: title + deal count on the left, the average itself as the
          hero figure on the right so it reads first, the way the Trend
          card's quarter progress does. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-serif text-base font-bold tracking-tight text-court-fg sm:text-lg">
            Average deal size
          </p>
          <p className="mt-0.5 text-xs text-court-fg-muted">{dealsLabel}</p>
        </div>
        <div className="shrink-0 rounded-2xl bg-court-brand-tint/50 px-4 py-2 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-court-brand-dark">
            Average
          </p>
          <p
            className={
              "mt-0.5 font-sans text-3xl font-extrabold leading-none tracking-tight tabular-nums " +
              (averageDealUsd > 0 ? "text-court-fg" : "text-court-fg-dim")
            }
          >
            {averageDealUsd > 0 ? formatUsd(averageDealUsd) : "—"}
          </p>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyBlock>No deal revenue logged this period yet.</EmptyBlock>
      ) : (
        <>
          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-court-fg-muted">
            Largest deals
          </p>
          <ul className="mt-1.5 space-y-1">
          {rows.map((r) => (
            <DealSizeRowItem
              key={r.id}
              name={r.name}
              detail={r.detail}
              revenueUsd={r.revenueUsd}
              pctOfMax={maxUsd > 0 ? (r.revenueUsd / maxUsd) * 100 : 0}
            />
          ))}
        </ul>
        </>
      )}
    </div>
  );
}

const PANEL_CLASS =
  "rounded-3xl bg-court-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_20px_rgba(0,0,0,0.08)]";

function Panel({
  title,
  subline,
  children,
}: {
  title: string;
  subline: string;
  children: React.ReactNode;
}) {
  return (
    <div className={PANEL_CLASS}>
      <p className="font-serif text-base font-bold tracking-tight text-court-fg sm:text-lg">
        {title}
      </p>
      <p className="mt-0.5 text-xs text-court-fg-muted">{subline}</p>
      {children}
    </div>
  );
}

function BarRow({
  name,
  count,
  revenueUsd,
  pctOfTotal,
  pctOfMax,
}: {
  name: string;
  count: number;
  revenueUsd: number;
  pctOfTotal: number;
  pctOfMax: number;
}) {
  // Bar width tracks share-of-max so the leader fills the row and
  // everything else reads relative to it. The text "%" column shows
  // share-of-total so the four columns sum cleanly.
  const pctLabel = `${Math.round(pctOfTotal)}%`;
  return (
    <li>
      <div className="px-1 py-1.5">
        <div className="flex items-baseline gap-3">
          <div className="min-w-0 flex-1 truncate text-sm font-medium text-court-fg">
            {name}
          </div>
          <div className="shrink-0 text-xs tabular-nums text-court-fg-muted">
            {count}
          </div>
          <div className="shrink-0 text-sm font-semibold tabular-nums tracking-tight text-court-fg">
            {formatUsd(revenueUsd)}
          </div>
          <div className="w-9 shrink-0 text-right text-xs tabular-nums text-court-fg-muted">
            {pctLabel}
          </div>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-court-surface-subtle">
          <div
            className="h-full rounded-full bg-court-brand"
            style={{ width: `${Math.max(0, Math.min(100, pctOfMax))}%` }}
          />
        </div>
      </div>
    </li>
  );
}

function DealSizeRowItem({
  name,
  detail,
  revenueUsd,
  pctOfMax,
}: {
  name: string;
  detail: string;
  revenueUsd: number;
  pctOfMax: number;
}) {
  return (
    <li>
      <div className="px-1 py-1.5">
        <div className="flex items-baseline gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-court-fg">
              {name}
            </div>
            {detail ? (
              <div className="truncate text-[11px] text-court-fg-muted">
                {detail}
              </div>
            ) : null}
          </div>
          <div className="shrink-0 text-sm font-semibold tabular-nums tracking-tight text-court-fg">
            {formatUsd(revenueUsd)}
          </div>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-court-surface-subtle">
          <div
            className="h-full rounded-full bg-court-brand"
            style={{ width: `${Math.max(0, Math.min(100, pctOfMax))}%` }}
          />
        </div>
      </div>
    </li>
  );
}

function OthersRow({
  count,
  revenueUsd,
  totalUsd,
}: {
  count: number;
  revenueUsd: number;
  totalUsd: number;
}) {
  const pct = totalUsd > 0 ? Math.round((revenueUsd / totalUsd) * 100) : 0;
  return (
    <li className="px-1 py-1.5">
      <div className="flex items-baseline gap-3">
        <div className="min-w-0 flex-1 truncate text-sm text-court-fg-muted">
          All others ({count})
        </div>
        <div className="shrink-0 text-sm font-medium tabular-nums text-court-fg-muted">
          {formatUsd(revenueUsd)}
        </div>
        <div className="w-9 shrink-0 text-right text-xs tabular-nums text-court-fg-muted">
          {pct}%
        </div>
      </div>
    </li>
  );
}

function TrendCard({
  quarterLabel,
  quarterMonths,
  currentMonth,
  monthlyRevenue,
  maxMonthUsd,
  quarterRevenueUsd,
  goalUsd,
  forecastQuarterUsd,
  daysInQuarter,
  daysElapsedInQuarter,
  cumulative,
  monthTicks,
}: {
  quarterLabel: string;
  quarterMonths: number[];
  currentMonth: number;
  monthlyRevenue: Map<number, number>;
  maxMonthUsd: number;
  quarterRevenueUsd: number;
  // Null when no goal is set for this quarter.
  goalUsd: number | null;
  forecastQuarterUsd: number;
  daysInQuarter: number;
  daysElapsedInQuarter: number;
  cumulative: number[];
  monthTicks: Array<{ day: number; label: string }>;
}) {
  const progressLabel = goalUsd
    ? `${formatUsd(quarterRevenueUsd)} / ${formatUsd(goalUsd)}`
    : formatUsd(quarterRevenueUsd);
  const forecastLabel = `${formatUsd(forecastQuarterUsd)} forecast ${quarterLabel} close`;

  return (
    <div className="rounded-3xl bg-court-surface p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_20px_rgba(0,0,0,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-serif text-base font-bold tracking-tight text-court-fg sm:text-lg">
            Trend · {quarterLabel}
          </p>
          <p className="mt-0.5 text-xs text-court-fg-muted">
            {goalUsd
              ? `Placed by month vs ${formatUsd(goalUsd)} quarterly goal`
              : "Placed by month. No quarterly goal set."}
          </p>
        </div>
        <div className="shrink-0 text-right text-xs font-semibold tabular-nums text-court-fg">
          {progressLabel}
        </div>
      </div>

      {maxMonthUsd === 0 ? (
        // Fallback: zero revenue across every month in the quarter would
        // otherwise render three flat 4%-tall bars stamped with $0 — the
        // chart reads as empty. Drop to a clean 3-column month + value
        // text layout instead so the panel still scans cleanly.
        <div className="mt-4 grid grid-cols-3 gap-3">
          {quarterMonths.map((m) => {
            const usd = monthlyRevenue.get(m) ?? 0;
            const isFuture = m > currentMonth;
            return (
              <div key={m} className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-court-fg-muted">
                  {MONTH_FULL[m].slice(0, 3)}
                </span>
                <span className="text-[18px] font-semibold tabular-nums text-court-fg">
                  {isFuture || usd === 0 ? "—" : formatUsd(usd)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 flex h-28 gap-3">
          {quarterMonths.map((m) => {
            const usd = monthlyRevenue.get(m) ?? 0;
            const heightPct = maxMonthUsd > 0 ? (usd / maxMonthUsd) * 100 : 0;
            const isFuture = m > currentMonth;
            return (
              <div key={m} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="relative flex w-full flex-1 items-end justify-center">
                  {isFuture ? (
                    <div className="h-full w-10 rounded-lg border border-dashed border-court-border bg-transparent" />
                  ) : usd === 0 ? (
                    // $0 month renders no bar at all — not even the track —
                    // so it reads clearly distinct from a month with revenue.
                    // The empty slot still occupies its flex-1 height so the
                    // sibling APR/MAY/JUN labels stay aligned.
                    null
                  ) : (
                    // Track + fill mirrors the Submitted → Placed funnel
                    // on the Scoreboard tab: bg-court-surface-subtle round
                    // box with overflow-hidden, fill absolutely positioned
                    // and grown via height % from the bottom. Tint instead
                    // of solid brand — the dark fill read too heavy.
                    <div className="relative h-full w-10 overflow-hidden rounded-lg bg-court-surface-subtle">
                      <div
                        className="absolute inset-x-0 bottom-0 bg-court-brand-tint"
                        style={{ height: `${heightPct}%`, minHeight: 3 }}
                      />
                      {/* This month's share of the quarterly goal. */}
                      {goalUsd ? (
                        <div className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums text-court-fg">
                          {Math.round((usd / goalUsd) * 100)}%
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-court-fg-muted">
                  {MONTH_FULL[m].slice(0, 3)}
                </div>
                <div className="text-[11px] font-semibold tabular-nums text-court-fg">
                  {isFuture ? "—" : formatUsd(usd)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-3 text-xs text-court-fg-muted">{forecastLabel}</p>

      {goalUsd ? (
        <RevenuePaceChart
          quarterLabel={quarterLabel}
          daysInQuarter={daysInQuarter}
          daysElapsed={daysElapsedInQuarter}
          cumulative={cumulative.length > 0 ? cumulative : [0]}
          goalUsd={goalUsd}
          forecastUsd={forecastQuarterUsd}
          monthTicks={monthTicks}
        />
      ) : null}
    </div>
  );
}

function EmptyBlock({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-court-border bg-court-surface-subtle px-3 py-4 text-center text-xs text-court-fg-muted">
      {children}
    </div>
  );
}
