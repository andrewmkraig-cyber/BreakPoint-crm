import { NextRequest, NextResponse } from "next/server";

import { runAutofillPass } from "@/lib/candidate-autofill";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Fills blank CPA status and expected pay from resumes, notes and call
// transcripts. Every 15 minutes (see vercel.json); the rules are in
// src/lib/candidate-autofill.ts.
//
// Auth: Vercel sends `Authorization: Bearer ${CRON_SECRET}`. Anything else
// is 401 - no session is attached to cron invocations.
function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  return (req.headers.get("authorization") ?? "") === `Bearer ${expected}`;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const org = await prisma.organization.findFirst({
    where: process.env.DEFAULT_ORG_ID ? { id: process.env.DEFAULT_ORG_ID } : {},
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!org) return NextResponse.json({ error: "no organization" }, { status: 500 });

  const result = await runAutofillPass(org.id);
  // eslint-disable-next-line no-console
  console.log("[cron candidate-autofill]", result);
  return NextResponse.json({ ok: true, ...result });
}
