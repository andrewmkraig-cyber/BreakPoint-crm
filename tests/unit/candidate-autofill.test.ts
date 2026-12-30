// Ace may only fill in CPA or pay when a source really says it.
//
//   npx tsx tests/unit/candidate-autofill.test.ts
import assert from "node:assert/strict";

import {
  checkAutofillAnswer,
  relevantLines,
  type AutofillSource,
} from "../../src/lib/candidate-autofill-rules";

const both = { cpa: true, comp: true };
const src = (id: string, kind: AutofillSource["kind"], text: string): AutofillSource => ({ id, kind, text, date: null });

// --- What gets read ---
assert.equal(relevantLines("Forklift operator\nShelved product\nOpened the store", both), "");
assert.match(relevantLines("Education\nBS Accounting\nLicensed CPA, Ohio\nExcel", both), /Licensed CPA, Ohio/);
assert.equal(relevantLines("Licensed CPA, Ohio", { cpa: false, comp: true }), "");
assert.match(relevantLines("0:12 +1216: I would need at least 120k", both), /120k/);

const resume = src("S1", "resume", "Jane Doe, CPA\nLicensed in Ohio since 2015\nCPA candidate, 2012");
const call = src("S2", "call", "2:10 +12165550100: I'd be looking for 140 to 150k base.\n2:20 +12165550100: No, I'm not a CPA yet.");

const check = (raw: unknown) => checkAutofillAnswer(raw, [resume, call]);

// --- CPA ---
assert.equal(check({ cpa: { status: "YES", source: "S1", quote: "Jane Doe, CPA" } }).cpa?.value, "YES");
assert.equal(check({ cpa: { status: "NO", source: "S2", quote: "No, I'm not a CPA yet." } }).cpa?.value, "NO");
// A No read off a resume may be out of date.
assert.equal(check({ cpa: { status: "NO", source: "S1", quote: "CPA candidate, 2012" } }).cpa, null);
// Words that are not in the source, the wrong source, or not about a CPA.
assert.equal(check({ cpa: { status: "YES", source: "S1", quote: "Active CPA license in Texas" } }).cpa, null);
assert.equal(check({ cpa: { status: "YES", source: "S2", quote: "Jane Doe, CPA" } }).cpa, null);
assert.equal(check({ cpa: { status: "YES", source: "S1", quote: "Licensed in Ohio since 2015" } }).cpa, null);
assert.equal(check({ cpa: { status: "UNKNOWN", source: "S1", quote: "Jane Doe, CPA" } }).cpa, null);

// --- Pay ---
const pay = (amount: number, unit: string, quote: string) =>
  check({ expected_pay: { amount, unit, source: "S2", quote } }).comp?.value ?? null;
assert.deepEqual(pay(140000, "year", "I'd be looking for 140 to 150k base."), { number: 140000, type: "salary" });
assert.equal(pay(135000, "year", "I'd be looking for 140 to 150k base."), null); // a number nobody said
assert.equal(pay(140, "year", "I'd be looking for 140 to 150k base."), null); // out of range
assert.equal(pay(140000, "month", "I'd be looking for 140 to 150k base."), null);
{
  const hourly = src("S1", "note", "Wants $27.50 an hour");
  const got = checkAutofillAnswer({ expected_pay: { amount: 27.5, unit: "hour", source: "S1", quote: "Wants $27.50 an hour" } }, [hourly]);
  assert.deepEqual(got.comp?.value, { number: 27.5, type: "hourly" });
}

// --- Junk never throws ---
for (const junk of [null, undefined, "x", [], { cpa: "YES" }, { cpa: { status: "YES" } }, { expected_pay: 5 }]) {
  assert.deepEqual(check(junk), { cpa: null, comp: null });
}

console.log("candidate-autofill: all assertions passed");
