// The rules behind Ace filling in CPA status and expected pay on its own.
// Pure (no prisma, no network) so every one of them is unit-tested in
// tests/unit/candidate-autofill.test.ts. The reading and writing live in
// src/lib/candidate-autofill.ts.
//
// Claude reads the lines this module picks out and answers with the exact
// words it relied on. Nothing is saved unless those words are really in the
// source and really support the answer, so a guess cannot reach a profile.

export type AutofillSourceKind = "resume" | "profile" | "note" | "call";

export type AutofillSource = {
  // Short handle Claude cites, e.g. "S2".
  id: string;
  kind: AutofillSourceKind;
  // When it was written, for "newest wins" and for the activity line.
  date: Date | null;
  text: string;
};

export type AutofillComp = { number: number; type: "salary" | "hourly" };

export type AutofillFinding<T> = {
  value: T;
  source: AutofillSource;
  quote: string;
};

export type AutofillAnswer = {
  cpa: AutofillFinding<"YES" | "NO"> | null;
  comp: AutofillFinding<AutofillComp> | null;
};

const CPA_RE = /\bC\.?P\.?A\b|certified public accountant/i;
const PAY_RE =
  /\$\s?\d|\b\d{2,3}(?:\.\d)?\s?k\b|\b\d{2,3},\d{3}\b|\b(?:salary|compensation|comp|base pay|pay rate|hourly rate|an hour|per hour)\b/i;

// The lines worth reading, each with two either side for context. Returns ""
// when the text says nothing about the wanted topics, which is how most
// candidates are settled without asking Claude at all.
export function relevantLines(
  text: string,
  want: { cpa: boolean; comp: boolean },
  maxChars = 6000,
): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const keep = new Set<number>();
  lines.forEach((line, i) => {
    if ((want.cpa && CPA_RE.test(line)) || (want.comp && PAY_RE.test(line))) {
      for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) keep.add(j);
    }
  });
  let out = "";
  for (let i = 0; i < lines.length; i++) {
    if (!keep.has(i)) continue;
    const line = lines[i].slice(0, 600);
    if (out.length + line.length + 1 > maxChars) break;
    out += (out ? "\n" : "") + line;
  }
  return out;
}

const squash = (s: string) =>
  s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();

function citedSource(
  raw: unknown,
  sources: ReadonlyArray<AutofillSource>,
): { source: AutofillSource; quote: string } | null {
  const o = raw as { source?: unknown; quote?: unknown } | null;
  if (!o || typeof o.source !== "string" || typeof o.quote !== "string") return null;
  const source = sources.find((s) => s.id === o.source);
  const quote = o.quote.trim();
  if (!source || quote.length < 3) return null;
  return squash(source.text).includes(squash(quote)) ? { source, quote } : null;
}

// Every amount written in the quote, in dollars: "120k", "$120,000", "$27.50".
function amountsIn(quote: string): number[] {
  const out: number[] = [];
  const re = /\$?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k\b)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(quote))) {
    const n = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    out.push(m[2] ? n * 1000 : n);
    // "somewhere around 120" and "120 to 130k" mean thousands.
    if (!m[2] && n >= 30 && n < 1000) out.push(n * 1000);
  }
  return out;
}

export function checkAutofillAnswer(
  raw: unknown,
  sources: ReadonlyArray<AutofillSource>,
): AutofillAnswer {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const answer: AutofillAnswer = { cpa: null, comp: null };

  const cpa = o.cpa as { status?: unknown } | null | undefined;
  const cpaCite = citedSource(cpa, sources);
  if (cpaCite && CPA_RE.test(cpaCite.quote)) {
    if (cpa?.status === "YES") answer.cpa = { value: "YES", ...cpaCite };
    // "CPA candidate" on a resume may be years old, so a No needs someone to
    // have said it on a call or in a note.
    if (cpa?.status === "NO" && (cpaCite.source.kind === "call" || cpaCite.source.kind === "note")) {
      answer.cpa = { value: "NO", ...cpaCite };
    }
  }

  const comp = o.expected_pay as { amount?: unknown; unit?: unknown } | null | undefined;
  const compCite = citedSource(comp, sources);
  if (compCite && typeof comp?.amount === "number") {
    const type = comp.unit === "hour" ? "hourly" : comp.unit === "year" ? "salary" : null;
    const inRange =
      type === "salary"
        ? comp.amount >= 25_000 && comp.amount <= 1_500_000
        : type === "hourly"
          ? comp.amount >= 10 && comp.amount <= 500
          : false;
    if (type && inRange && amountsIn(compCite.quote).includes(comp.amount)) {
      answer.comp = { value: { number: comp.amount, type }, ...compCite };
    }
  }
  return answer;
}
