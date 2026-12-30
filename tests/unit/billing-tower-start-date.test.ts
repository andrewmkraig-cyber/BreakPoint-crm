// The Billing Tower books a placement's money in the quarter the candidate
// STARTED, not the quarter the invoice falls due (Andrew, 2026-09-22).
// David Foreman: $70,000 x 10% at Solutionwhere on Net 10 terms, started
// September 21, invoice due October 1. The tower read him in Q4; the deal
// happened in Q3. scheduledAt (when the money arrives) is kept for the
// Cash Forecast; bookedAt (placement start) is what the tower windows on.
//
//   npx tsx tests/unit/billing-tower-start-date.test.ts
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";

import * as billing from "../../src/lib/billing-events";

const { expandPlacementBillingEvents, expandRetainedInvoiceEvents } = billing;
type PlacementForBilling = import("../../src/lib/billing-events").PlacementForBilling;

const d = (iso: string) => new Date(iso);
const day = (x: Date) => x.toISOString().slice(0, 10);

const davidBase: PlacementForBilling = {
  id: "david",
  retainedSearchId: null,
  feeTotal: 5000,
  expectedStartDate: d("2026-09-21T00:00:00Z"),
  placedAt: d("2026-09-15T20:43:31Z"),
  startConfirmedAt: d("2026-09-22T12:01:33Z"),
  useCustomTerms: false,
  inst1Amount: null,
  inst1DaysAfterStart: null,
  inst2Amount: null,
  inst2DaysAfterStart: null,
  inst3Amount: null,
  inst3DaysAfterStart: null,
  invoices: [],
};

// --- Branch 1: a SENT invoice due next quarter books on the start date ---
{
  const events = expandPlacementBillingEvents({
    ...davidBase,
    invoices: [
      {
        id: "INV-1068",
        status: "SENT",
        feeAmount: new Prisma.Decimal("5000"),
        dueDate: d("2026-10-01T00:00:00Z"),
        sentAt: d("2026-09-22T12:02:39Z"),
        paidAt: null,
        isFuture: false,
        createdAt: d("2026-09-22T12:01:33Z"),
      },
    ],
  });
  assert.equal(events.length, 1);
  assert.equal(day(events[0].scheduledAt), "2026-10-01", "cash still expected on the due date");
  assert.equal(day(events[0].bookedAt), "2026-09-21", "but the deal books on the start date");
  assert.equal(events[0].amountCents, 500_000);
}

// --- Branch 1: a PAID invoice books on the start date too, not paidAt ---
{
  const events = expandPlacementBillingEvents({
    ...davidBase,
    invoices: [
      {
        id: "INV-1068",
        status: "PAID",
        feeAmount: new Prisma.Decimal("5000"),
        dueDate: d("2026-10-01T00:00:00Z"),
        sentAt: d("2026-09-22T12:02:39Z"),
        paidAt: d("2026-10-06T15:00:00Z"),
        isFuture: false,
        createdAt: d("2026-09-22T12:01:33Z"),
      },
    ],
  });
  assert.equal(day(events[0].bookedAt), "2026-09-21");
  assert.equal(day(events[0].paidAt as Date), "2026-10-06");
}

// --- Branch 2: each installment books on ITS day of the schedule -----------
{
  const events = expandPlacementBillingEvents({
    ...davidBase,
    feeTotal: 30000,
    useCustomTerms: true,
    inst1Amount: 10000,
    inst1DaysAfterStart: 0,
    inst2Amount: 10000,
    inst2DaysAfterStart: 30,
    inst3Amount: 10000,
    inst3DaysAfterStart: 60,
  });
  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((e) => day(e.scheduledAt)),
    ["2026-09-21", "2026-10-21", "2026-11-20"],
    "cash lands on the installment schedule",
  );
  assert.deepEqual(
    events.map((e) => day(e.bookedAt)),
    ["2026-09-21", "2026-10-21", "2026-11-20"],
    "and books on the same days, not all at the start",
  );
}

// --- Branch 1 with installment INVOICES: Ethan Larocca, started June 1 on a
//     10 / 90 day schedule. Installment 2 is due August 30 and books there
//     (Q3), while a standard invoice on the same placement would book on the
//     June 1 start. Latisha Ryder's 180-day second installment likewise
//     books in Q2 of the following year, not in her start quarter. ----------
{
  const ethan: PlacementForBilling = {
    ...davidBase,
    id: "ethan",
    feeTotal: 7500,
    expectedStartDate: d("2026-06-01T00:00:00Z"),
    placedAt: d("2026-05-15T19:45:22Z"),
    startConfirmedAt: d("2026-06-01T15:09:09Z"),
    useCustomTerms: true,
    inst1Amount: 3750,
    inst1DaysAfterStart: 10,
    inst2Amount: 3750,
    inst2DaysAfterStart: 90,
    invoices: [
      {
        id: "INV-1054",
        status: "PAID",
        feeAmount: new Prisma.Decimal("3750"),
        dueDate: d("2026-06-11T00:00:00Z"),
        sentAt: d("2026-06-01T16:00:00Z"),
        paidAt: d("2026-06-20T00:00:00Z"),
        isFuture: false,
        createdAt: d("2026-06-01T15:09:09Z"),
        notes: "Installment 1 of 2 - custom payment agreement",
      },
      {
        id: "INV-1055",
        status: "PAID",
        feeAmount: new Prisma.Decimal("3750"),
        dueDate: d("2026-08-30T00:00:00Z"),
        sentAt: d("2026-08-30T16:00:00Z"),
        paidAt: d("2026-09-10T00:00:00Z"),
        isFuture: false,
        createdAt: d("2026-06-01T15:09:09Z"),
        notes: "Future - Installment 2 of 2 - do not send until Aug 30, 2026 - custom payment agreement",
      },
    ],
  };
  const events = expandPlacementBillingEvents(ethan);
  assert.deepEqual(events.map((e) => day(e.bookedAt)), ["2026-06-11", "2026-08-30"]);

  const latisha = expandPlacementBillingEvents({
    ...davidBase,
    id: "latisha",
    feeTotal: 10000,
    expectedStartDate: d("2026-10-05T00:00:00Z"),
    placedAt: d("2026-09-16T17:46:18Z"),
    startConfirmedAt: null,
    useCustomTerms: true,
    inst1Amount: 6000,
    inst1DaysAfterStart: 10,
    inst2Amount: 4000,
    inst2DaysAfterStart: 180,
  });
  assert.deepEqual(latisha.map((e) => day(e.bookedAt)), ["2026-10-15", "2027-04-03"]);
}

// --- Branch 3: flat fee, no invoice yet, books and lands on the start ---
{
  const events = expandPlacementBillingEvents(davidBase);
  assert.equal(events.length, 1);
  assert.equal(day(events[0].scheduledAt), "2026-09-21");
  assert.equal(day(events[0].bookedAt), "2026-09-21");
  assert.equal(events[0].source, "fee_total");
}

// --- Earliest-wins anchor still applies: a late confirmation cannot push
//     the booking into the next quarter -------------------------------------
{
  const events = expandPlacementBillingEvents({
    ...davidBase,
    startConfirmedAt: d("2026-10-10T14:00:00Z"),
    invoices: [
      {
        id: "INV-late",
        status: "SENT",
        feeAmount: new Prisma.Decimal("5000"),
        dueDate: d("2026-10-20T00:00:00Z"),
        sentAt: d("2026-10-10T14:05:00Z"),
        paidAt: null,
        isFuture: false,
        createdAt: d("2026-10-10T14:00:00Z"),
      },
    ],
  });
  assert.equal(day(events[0].bookedAt), "2026-09-21");
}

// --- A retained invoice has no start date, so it books when it is due ---
{
  const events = expandRetainedInvoiceEvents([
    {
      id: "INV-ret",
      retainedSearchId: "rs1",
      status: "SENT",
      feeAmount: new Prisma.Decimal("12500"),
      dueDate: d("2026-10-01T00:00:00Z"),
      sentAt: d("2026-09-22T12:02:39Z"),
      paidAt: null,
      isFuture: false,
      createdAt: d("2026-09-22T12:01:33Z"),
    },
  ]);
  assert.equal(events.length, 1);
  assert.equal(day(events[0].bookedAt), "2026-10-01");
  assert.equal(day(events[0].scheduledAt), "2026-10-01");
}

// --- A placement that filled a retained search still contributes nothing ---
assert.equal(
  expandPlacementBillingEvents({ ...davidBase, retainedSearchId: "rs1" }).length,
  0,
);

// --- A fall-off refund is one negative "paid" event on the refund date ---
// Tyler Engstrom: $10,000 paid September 15 for an August 12 start, then
// $5,000 sent back after he was laid off. The invoice stays as sent; the
// refund is its own line, so the sum reads $5,000 net and the refund books
// in the quarter the cash actually left, not the deal's start quarter.
{
  const events = expandPlacementBillingEvents({
    ...davidBase,
    id: "tyler",
    feeTotal: 10000,
    expectedStartDate: d("2026-08-12T00:00:00Z"),
    placedAt: d("2026-08-04T15:37:20Z"),
    startConfirmedAt: null,
    fellOffAt: d("2026-10-01T00:00:00Z"),
    refundAmount: 5000,
    refundedAt: d("2026-10-10T00:00:00Z"),
    invoices: [
      {
        id: "INV-1061",
        status: "PAID",
        feeAmount: new Prisma.Decimal("10000"),
        dueDate: d("2026-09-11T00:00:00Z"),
        sentAt: d("2026-08-12T14:00:00Z"),
        paidAt: d("2026-09-15T14:13:23Z"),
        isFuture: false,
        createdAt: d("2026-08-12T13:59:00Z"),
      },
    ],
  });
  assert.equal(events.length, 2);
  const refund = events.find((e) => e.source === "refund");
  assert.ok(refund, "refund event present");
  assert.equal(refund.amountCents, -500000);
  assert.equal(refund.status, "paid");
  assert.equal(day(refund.bookedAt), "2026-10-10");
  assert.equal(day(refund.paidAt!), "2026-10-10");
  assert.equal(day(events[0].bookedAt), "2026-08-12");
  assert.equal(events.reduce((s, e) => s + e.amountCents, 0), 500000);
}

// --- No refund date falls back to the fall-off date; no amount means no event ---
{
  const withFallback = expandPlacementBillingEvents({
    ...davidBase,
    fellOffAt: d("2026-10-03T00:00:00Z"),
    refundAmount: 1000,
    refundedAt: null,
  });
  const refund = withFallback.find((e) => e.source === "refund");
  assert.ok(refund);
  assert.equal(day(refund.bookedAt), "2026-10-03");
  const none = expandPlacementBillingEvents({
    ...davidBase,
    fellOffAt: d("2026-10-03T00:00:00Z"),
    refundAmount: null,
  });
  assert.equal(none.some((e) => e.source === "refund"), false);
}

// --- summarizeBillingEvents: a refund moves dollars, never counts ---
{
  const { summarizeBillingEvents } = billing;
  const base = {
    placementId: "x",
    retainedSearchId: null,
    scheduledAt: d("2026-10-10T00:00:00Z"),
    bookedAt: d("2026-10-10T00:00:00Z"),
    invoiceId: null,
  };
  const summary = summarizeBillingEvents([
    { ...base, amountCents: 600000, paidAt: d("2026-10-15T00:00:00Z"), status: "paid", source: "invoice" },
    { ...base, amountCents: 1425000, paidAt: null, status: "scheduled", source: "fee_total" },
    { ...base, amountCents: -500000, paidAt: d("2026-10-10T00:00:00Z"), status: "paid", source: "refund" },
  ]);
  assert.equal(summary.revenueCents, 1525000);
  assert.equal(summary.revenueCount, 2);
  assert.equal(summary.collectedCents, 100000);
  assert.equal(summary.collectedCount, 1);
  assert.equal(summary.outstandingCents, 1425000);
  assert.equal(summary.outstandingCount, 1);
}

// --- windowRevenueEvents: Billed goes by start, Collected by payment day ---
{
  const { windowRevenueEvents, sumEventCents, billingDayMarker } = billing;
  const base = { placementId: "x", retainedSearchId: null, invoiceId: null };
  const q3 = [d("2026-07-01T00:00:00Z"), d("2026-09-30T00:00:00Z")] as const;
  const q4 = [d("2026-10-01T00:00:00Z"), d("2026-12-31T00:00:00Z")] as const;
  const events = [
    // Louise: started September 14, paid in October. Q3 billed, Q4 collected.
    { ...base, amountCents: 3262500, status: "paid" as const, source: "invoice" as const,
      scheduledAt: d("2026-10-14T00:00:00Z"), bookedAt: d("2026-09-14T00:00:00Z"), paidAt: d("2026-10-12T15:00:00Z") },
    // Tyler's refund, both on the day the money went back.
    { ...base, amountCents: -500000, status: "paid" as const, source: "refund" as const,
      scheduledAt: d("2026-09-29T00:00:00Z"), bookedAt: d("2026-09-29T00:00:00Z"), paidAt: d("2026-09-29T00:00:00Z") },
    // Starts on the first day of Q4 (date-only) and is not paid.
    { ...base, amountCents: 600000, status: "sent" as const, source: "invoice" as const,
      scheduledAt: d("2026-10-31T00:00:00Z"), bookedAt: d("2026-10-01T00:00:00Z"), paidAt: null },
    // Paid at 8pm Eastern on September 30, which is already October in UTC.
    { ...base, amountCents: 100000, status: "paid" as const, source: "invoice" as const,
      scheduledAt: d("2026-09-10T00:00:00Z"), bookedAt: d("2026-08-31T00:00:00Z"), paidAt: d("2026-10-01T00:30:00Z") },
  ];
  const inQ3 = windowRevenueEvents(events, ...q3);
  const inQ4 = windowRevenueEvents(events, ...q4);
  assert.equal(sumEventCents(inQ3.billed), 3262500 - 500000 + 100000);
  assert.equal(sumEventCents(inQ3.collected), -500000 + 100000);
  assert.equal(sumEventCents(inQ4.billed), 600000);
  assert.equal(sumEventCents(inQ4.collected), 3262500);
  assert.equal(new Date(billingDayMarker(d("2026-10-01T00:30:00Z"))).toISOString().slice(0, 10), "2026-09-30");
}

console.log("billing-tower-start-date: all assertions passed");
