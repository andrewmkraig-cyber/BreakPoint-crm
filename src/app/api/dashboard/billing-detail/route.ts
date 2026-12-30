import { NextRequest, NextResponse } from "next/server";

import { getCurrentOrg } from "@/lib/auth/getCurrentOrg";
import { prisma } from "@/lib/prisma";
import {
  getRevenueEvents,
  sumEventCents,
  type BillingEventStatus,
  type BillingEventWithPlacement,
} from "@/lib/billing-events";
import { goalsPeriod } from "@/app/dashboard/goals-period";
import { listPlacedDeals, type PlacedDeal } from "@/lib/goals/metrics";
import { resolveTimeRange } from "@/lib/time-range";
// Same formatter the Billing Tower tiles use, so a row, this popup's
// total and the number that opened it are the same string of digits.
import { formatUsdExactFromCents } from "@/lib/money";

export const dynamic = "force-dynamic";

// Backs the Clubhouse Billing Tower drill-down popups — the sibling of
// /api/dashboard/kpi-detail, which does the same job for the six activity
// tiles above the tower.
//
// Given a kind + time range, returns the individual lines behind one of the
// tower's numbers. Every kind reads the SAME function the tile totals, so the
// list always adds up to the number that opened it:
//
//   placed      - deals closed in the window (listPlacedDeals)
//   billed      - everything booked in the window (getRevenueEvents.billed)
//   collected   - cash that arrived in it (getRevenueEvents.collected)
//   outstanding - the unpaid lines of billed
//
// Query params:
//   kind  = placed | billed | collected | outstanding
//   range = encoded TimeRangeSelection, e.g. "quarter.0" / "year.0"
//           (defaults to the current quarter, the tower's default window)
//
// Every read is org-scoped via getCurrentOrg() (Rule 8).

const KINDS = ["placed", "billed", "collected", "outstanding"] as const;
type Kind = (typeof KINDS)[number];

export type BillingDetailRow = {
  key: string;
  // Candidate name — the row's headline.
  title: string;
  // "Client - Job title", blank when neither resolves.
  subtitle: string;
  // "$8,750"
  amountLabel: string;
  // "Aug 12, 2026" — when this dollar lands on the books.
  dateLabel: string;
  // "Paid" / "Invoice sent" / "Draft invoice" / "Scheduled" / …
  statusLabel: string;
  paid: boolean;
  // Candidate page, or null when the placement has no Ace-native candidate.
  href: string | null;
};

export type BillingDetailResponse = {
  rows: BillingDetailRow[];
  count: number;
  // Sum of the returned rows, formatted. Lets the popup header prove it
  // reconciles to the tower tile without the client re-adding cents.
  totalLabel: string;
  // Distinct placements behind the rows. A split-fee or installment deal
  // contributes several lines, so this is the deal count, not the line count.
  dealCount: number;
  // Total divided by dealCount, formatted. Null when there are no rows.
  averageDealLabel: string | null;
  // "Q3 2026" / "YTD 2026"
  periodLabel: string;
};

const ET = "America/New_York";

// Plain-English status wording. The internal taxonomy is documented in
// billing-events.ts; these are the recruiter-facing labels.
const STATUS_LABEL: Record<BillingEventStatus, string> = {
  paid: "Paid",
  sent: "Invoice sent",
  draft: "Draft invoice",
  future_draft: "Scheduled invoice",
  scheduled: "Not invoiced yet",
};

function candLabel(
  c: { firstName: string; lastName: string | null } | null,
  rfId?: number | null,
): string {
  if (!c) return rfId != null ? `Candidate #${rfId}` : "Unknown candidate";
  const last = c.lastName?.trim();
  return last ? `${c.firstName} ${last}` : c.firstName;
}

// "Aug 12, 2026" — anchored to Eastern so a UTC server doesn't shift the day.
// bookedAt is a date-only value (a start date or an installment day, stored
// at midnight UTC), so it reads in UTC. Formatting it in Eastern, as this did
// before, shifted midnight UTC back to the previous evening and printed the
// day before the start date (David's September 21 read "Sep 20"). A value
// carrying a time of day is a real instant and still reads in Eastern. Same
// rule as formatDate in lib/utils and the KPI drill-down's shortDate.
function shortDate(d: Date): string {
  const dateOnly =
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: dateOnly ? "UTC" : ET,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const kindParam = url.searchParams.get("kind");
  const rangeParam = url.searchParams.get("range");

  if (!KINDS.includes(kindParam as Kind)) {
    return NextResponse.json({ error: "invalid kind" }, { status: 400 });
  }
  const kind = kindParam as Kind;

  const org = await getCurrentOrg();
  // Same period math the tower uses; default to the current quarter (the
  // tower's default window) when no/invalid range is supplied.
  const selection = resolveTimeRange(rangeParam, { grain: "QUARTER", offset: 0 });
  const { rangeStart, rangeEnd, label } = goalsPeriod(selection);

  if (kind === "placed") {
    const deals = await listPlacedDeals(org.id, rangeStart, rangeEnd, null);
    const totalCents = Math.round(
      deals.reduce((s, d) => s + (d.amount ?? 0), 0) * 100,
    );
    // Free replacements and deals with no fee yet are listed, so the count
    // matches the tile, but left out of the average.
    const withFee = deals.filter((d) => (d.amount ?? 0) > 0).length;
    const body: BillingDetailResponse = {
      rows: deals.map(toPlacedRow),
      count: deals.length,
      totalLabel: formatUsdExactFromCents(totalCents),
      dealCount: deals.length,
      averageDealLabel:
        withFee > 0 ? formatUsdExactFromCents(Math.round(totalCents / withFee)) : null,
      periodLabel: label,
    };
    return NextResponse.json(body);
  }

  const events = await getRevenueEvents(org.id, rangeStart, rangeEnd, prisma);
  const scoped =
    kind === "collected"
      ? events.collected
      : kind === "outstanding"
        ? events.billed.filter((e) => e.status !== "paid")
        : events.billed;
  // The date that put the row in this period: the day it was paid for
  // Collected, the day it booked for the rest.
  const dateOf = (e: BillingEventWithPlacement) =>
    kind === "collected" ? e.paidAt ?? e.scheduledAt : e.bookedAt;

  // Earliest first, the order things happened in the period.
  const sorted = [...scoped].sort(
    (a, b) => dateOf(a).getTime() - dateOf(b).getTime(),
  );

  const totalCents = sumEventCents(sorted);
  // Average per deal, not per line: installments and split fees would
  // otherwise drag the average down below what a placement actually bills.
  // A refund line is not a deal either: it lowers the total (so the
  // average reads net) but never adds to the count.
  const dealCount = new Set(
    sorted.filter((e) => e.source !== "refund").map((e) => e.placement.id),
  ).size;

  const body: BillingDetailResponse = {
    rows: sorted.map((e, i) => toRow(e, i, dateOf(e))),
    count: sorted.length,
    totalLabel: formatUsdExactFromCents(totalCents),
    dealCount,
    averageDealLabel:
      dealCount > 0 ? formatUsdExactFromCents(Math.round(totalCents / dealCount)) : null,
    periodLabel: label,
  };
  return NextResponse.json(body);
}

function toPlacedRow(d: PlacedDeal): BillingDetailRow {
  return {
    key: d.id,
    title: d.candidateName || d.clientName || "Unknown candidate",
    subtitle: [d.candidateName ? d.clientName : null, d.role]
      .filter((s): s is string => Boolean(s))
      .join(" - "),
    amountLabel: d.amount == null ? "No fee" : formatUsdExactFromCents(Math.round(d.amount * 100)),
    dateLabel: shortDate(d.placedAt),
    statusLabel: "Placed",
    paid: false,
    href: d.candidateId ? `/candidates/${d.candidateId}` : null,
  };
}

function toRow(e: BillingEventWithPlacement, i: number, date: Date): BillingDetailRow {
  const p = e.placement;
  const refund = e.source === "refund";
  const subtitle = [p.client?.name?.trim(), p.job?.title?.trim()]
    .filter((s): s is string => Boolean(s))
    .join(" - ");
  return {
    // A placement can contribute several events (installments), so the
    // placement id alone is not unique — pair it with the index.
    key: `${p.id}:${e.invoiceId ?? e.source}:${i}`,
    // A fall-off refund is a negative line. Name it so the list reads
    // "Refund · Tyler Engstrom  -$5,000" instead of a bare negative number.
    title: refund
      ? `Refund · ${candLabel(p.candidate, p.candidateRfId)}`
      : candLabel(p.candidate, p.candidateRfId),
    subtitle,
    amountLabel: formatUsdExactFromCents(e.amountCents),
    dateLabel: shortDate(date),
    statusLabel: refund ? "Refunded" : STATUS_LABEL[e.status],
    paid: e.status === "paid",
    href: p.candidate ? `/candidates/${p.candidate.id}` : null,
  };
}
