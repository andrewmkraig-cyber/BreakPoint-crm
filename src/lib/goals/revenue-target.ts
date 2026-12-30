import { prisma } from "@/lib/prisma";

// The company revenue target for the quarter or year containing `marker`,
// read from the Goal table - the one place a target is set (the Goals tab).
// Clubhouse, Metrics and Placements all read it here, so they cannot measure
// the desk against different numbers. They used to: the Clubhouse carried a
// hardcoded $300k annual target while the real 2026 goal was $500k.
//
// Null means nobody has set a goal for that window. Callers say so rather
// than falling back to a number nobody chose.
//
// `marker` is a UTC calendar-date marker, the form Goal.periodStart and
// periodEnd are stored in (see etWindow for why instants are not compared).
export async function getRevenueTarget(
  organizationId: string,
  period: "QUARTERLY" | "ANNUAL",
  marker: Date,
): Promise<number | null> {
  const goals = await prisma.goal.findMany({
    where: {
      organizationId,
      metric: "REVENUE",
      status: "ACTIVE",
      period,
      periodStart: { lte: marker },
      periodEnd: { gte: marker },
    },
    select: { targetValue: true, ownerUserId: true },
    orderBy: { createdAt: "asc" },
  });
  const goal = goals.find((g) => g.ownerUserId == null) ?? goals[0];
  return goal ? Number(goal.targetValue) : null;
}
