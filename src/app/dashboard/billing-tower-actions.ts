"use server";

import { goalsPeriod } from "@/app/dashboard/goals-period";
import { getCurrentOrg } from "@/lib/auth/getCurrentOrg";
import { getRevenueEvents, summarizeBillingEvents } from "@/lib/billing-events";
import { listPlacedDeals, resolvePlacements } from "@/lib/goals/metrics";
import { getRevenueTarget } from "@/lib/goals/revenue-target";
import { prisma } from "@/lib/prisma";
import type { TimeRangeSelection } from "@/lib/time-range";

export type BillingTowerData = {
  // Fees on deals closed in the window. The goal is measured on this.
  placedUsd: number;
  placedCount: number;
  // Fees that booked in the window (by start date), paid or not.
  billedUsd: number;
  billedCount: number;
  // Cash that arrived in the window, whichever period it was billed in.
  collectedUsd: number;
  collectedCount: number;
  // The unpaid part of billedUsd.
  outstandingUsd: number;
  outstandingCount: number;
  // Null when no goal is set for the window.
  goalUsd: number | null;
  goalPct: number;
  goalPeriodLabel: string;
  // Plain-English label of the selected window. "Q3 2026" / "YTD 2026".
  periodLabel: string;
};

// The full Billing Tower payload for a window. Used by the initial render
// (my-dashboard.tsx passes the current quarter down) and by the
// dropdown-driven refetch in financial-strip.tsx.
//
// Nothing is calculated here. Placed, Billed and Collected are the same
// three measures Goals, Metrics and Invoices show, from the same functions,
// and the target is the one set on the Goals tab.
export async function getBillingTowerData(
  selection: TimeRangeSelection,
): Promise<BillingTowerData> {
  const org = await getCurrentOrg();
  const { rangeStart, rangeEnd, label } = goalsPeriod(selection);

  const goalPeriod =
    selection.grain === "QUARTER"
      ? ("QUARTERLY" as const)
      : selection.grain === "YEAR"
        ? ("ANNUAL" as const)
        : null;

  const [deals, placedCount, events, goalUsd] = await Promise.all([
    listPlacedDeals(org.id, rangeStart, rangeEnd, null),
    resolvePlacements(org.id, rangeStart, rangeEnd, null),
    getRevenueEvents(org.id, rangeStart, rangeEnd, prisma),
    goalPeriod ? getRevenueTarget(org.id, goalPeriod, rangeStart) : null,
  ]);

  const placedUsd = deals.reduce((s, d) => s + (d.amount ?? 0), 0);
  const billed = summarizeBillingEvents(events.billed);
  const collected = summarizeBillingEvents(events.collected);
  return {
    placedUsd,
    placedCount,
    billedUsd: billed.revenueCents / 100,
    billedCount: billed.revenueCount,
    collectedUsd: collected.collectedCents / 100,
    collectedCount: collected.collectedCount,
    outstandingUsd: billed.outstandingCents / 100,
    outstandingCount: billed.outstandingCount,
    goalUsd,
    goalPct: goalUsd ? (placedUsd / goalUsd) * 100 : 0,
    goalPeriodLabel:
      goalPeriod === "QUARTERLY"
        ? "Quarterly Goal"
        : goalPeriod === "ANNUAL"
          ? "Annual Goal"
          : label,
    periodLabel: label,
  };
}
