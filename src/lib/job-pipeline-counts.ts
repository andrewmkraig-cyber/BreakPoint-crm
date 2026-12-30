import { prisma } from "@/lib/prisma";
import {
  addToJobCounts,
  canonicalStage,
  emptyJobCounts,
  type JobPipelineCounts,
} from "@/lib/rf-payload-shapes";

// Submitted / Interviewing / Offer / Pending Start / Hired per job, keyed by
// Job.id (cuid). ONE definition for the /jobs list and the Jobs table on a
// client, so neither can disagree with the Pipeline.
//
// Placement.stage is the only source (architecture rule 13). The two screens
// used to count from different places and both read false zeros (2026-12-30):
// /jobs walked the stage names frozen in the import payload, which never see
// a candidate or a stage move made in Ace, and the client table grouped on
// the import id, which every job created in Ace leaves empty.
//
// Cancelled rows are out, matching the Pipeline's counts. Fell-off rows stay
// in Hired, also matching.
export async function getJobPipelineCounts(
  organizationId: string,
  jobs: ReadonlyArray<{ id: string; legacyRfId: number | null }>,
): Promise<Map<string, JobPipelineCounts>> {
  const out = new Map<string, JobPipelineCounts>();
  if (jobs.length === 0) return out;

  const cuids = new Set(jobs.map((j) => j.id));
  const cuidByLegacyId = new Map<number, string>();
  for (const j of jobs) {
    if (j.legacyRfId != null) cuidByLegacyId.set(j.legacyRfId, j.id);
  }

  const groups = await prisma.placement.groupBy({
    by: ["jobId", "jobRfId", "stage"],
    where: { organizationId, stage: { not: "cancelled" } },
    _count: { _all: true },
  });

  for (const g of groups) {
    // jobId is on every row since the backfill; the import id only catches a
    // straggler that never got one.
    const cuid =
      g.jobId ?? (g.jobRfId != null ? cuidByLegacyId.get(g.jobRfId) : undefined);
    if (!cuid || !cuids.has(cuid)) continue;
    const counts = out.get(cuid) ?? emptyJobCounts();
    addToJobCounts(counts, canonicalStage(g.stage), g._count._all);
    out.set(cuid, counts);
  }
  return out;
}
