import type { Prisma } from "@prisma/client";

// Plain-English renderer for ActivityLog rows. ONE definition, shared by
// the /api/activity feed (candidate / client / job Activity cards) and
// the two assistant context builders, so a human and the Ace Assistant
// read the same sentence for the same row.
//
// Trigger-email rows are the reason this lives here. fireTriggerAndLog
// writes a row for every auto-fire attempt, with metadata.fireStatus
// saying what actually happened (sent / drafted / skipped / error). Before
// 2026-12-07 those rows fell through to the titleized actionType, so a
// SKIPPED fire rendered as "Candidate Applied Confirmation Email" and read
// as if the candidate had received one (Andrew, 2026-12-07: "it's still
// showing they received an email but they didn't"). Every trigger row now
// states its outcome, and a skip says why.

export function readActivityString(
  meta: Record<string, unknown> | null,
  key: string,
): string | null {
  if (!meta) return null;
  const v = meta[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

export function activityMeta(meta: Prisma.JsonValue | null | unknown): Record<string, unknown> | null {
  return meta && typeof meta === "object" && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : null;
}

// actionType -> what the recruiter calls the email. Keep in step with the
// actionType strings passed to fireTriggerAndLog / logFire.
const TRIGGER_EMAIL_LABELS: Record<string, string> = {
  candidate_applied_confirmation_email: "Applied confirmation email",
  candidate_submission_confirmation_email: "Submittal confirmation email",
  candidate_rejection_email: "Rejection email",
  offer_extended_email: "Offer extended email",
  offer_acceptance_email: "Offer acceptance email",
  candidate_hired_welcome_email: "Welcome email",
  reference_check_request_email: "Reference check request email",
};

// FireResult skip reasons (trigger-fire.ts / templated-email.ts) in
// recruiter words. Unknown reasons fall back to the raw token, spaced.
const SKIP_REASONS: Record<string, string> = {
  trigger_disabled: "trigger is turned off",
  inactive: "template is inactive",
  manual_only: "template is manual only",
  missing: "no template for this trigger",
  no_recipient: "no email address on file",
};

export function isTriggerEmailAction(actionType: string): boolean {
  return actionType in TRIGGER_EMAIL_LABELS;
}

function describeTriggerEmail(label: string, meta: Record<string, unknown> | null): string {
  const status = readActivityString(meta, "fireStatus");
  const detail = activityMeta(meta?.fireDetail ?? null);
  const to = readActivityString(meta, "to") ?? readActivityString(detail, "to");
  const subject = readActivityString(detail, "subject");
  switch (status) {
    case "sent":
      return `${label} sent${to ? ` to ${to}` : ""}${subject ? `: ${subject}` : ""}`;
    case "drafted":
      return `${label} drafted in Gmail, not sent${to ? ` (to ${to})` : ""}`;
    case "skipped": {
      const reason = readActivityString(detail, "reason");
      const why = reason ? SKIP_REASONS[reason] ?? reason.replace(/_/g, " ") : null;
      return `${label} not sent${why ? ` - ${why}` : ""}`;
    }
    case "error":
      return `${label} failed to send`;
    default:
      // No fireStatus on the row: never imply delivery.
      return `${label} - outcome not recorded`;
  }
}

export function describeActivity(
  actionType: string,
  meta: Record<string, unknown> | null,
): string {
  const triggerLabel = TRIGGER_EMAIL_LABELS[actionType];
  if (triggerLabel) return describeTriggerEmail(triggerLabel, meta);

  const jobTitle = readActivityString(meta, "jobTitle");
  const clientName = readActivityString(meta, "clientName");
  const recipient = readActivityString(meta, "recipientEmail");
  const subject = readActivityString(meta, "subject");
  const kind = readActivityString(meta, "kind");
  const reason = readActivityString(meta, "reason");

  switch (actionType) {
    case "candidate_created":
      return "Candidate created";
    case "candidate_autofilled": {
      const part = (label: string, value: string | null, from: string | null) =>
        value ? `${label}: ${value}${from ? ` (${from})` : ""}` : null;
      const cpa = readActivityString(meta, "cpa");
      const parts = [
        part("CPA", cpa === "YES" ? "Yes" : cpa === "NO" ? "No" : null, readActivityString(meta, "cpaFrom")),
        part("expected pay", readActivityString(meta, "comp"), readActivityString(meta, "compFrom")),
      ].filter(Boolean);
      return `Ace filled in ${parts.join("; ")}`;
    }
    case "candidate_applied_to_job": {
      const at = clientName ? ` at ${clientName}` : "";
      return `Applied to ${jobTitle ?? "a job"}${at}`;
    }
    case "submittal_sent": {
      const forJob = jobTitle ? ` for ${jobTitle}` : "";
      return `Submitted${clientName ? ` to ${clientName}` : ""}${forJob}`;
    }
    case "offer_extended":
      return `Offer extended${jobTitle ? ` for ${jobTitle}` : ""}`;
    case "placement_confirmed":
      return "Placement confirmed";
    case "interview_scheduled":
      return `Interview scheduled${jobTitle ? ` for ${jobTitle}` : ""}`;
    case "interview_cancelled":
      return "Interview cancelled";
    case "email_sent": {
      const head = kind === "interview_invite" ? "Interview invite sent" : "Email sent";
      const to = recipient ? ` to ${recipient}` : "";
      const subj = subject ? `: ${subject}` : "";
      return `${head}${to}${subj}`;
    }
    case "cancel_placement":
      return `Placement cancelled${reason ? `: ${reason}` : ""}`;
    case "reject":
      return `Candidate rejected${reason ? `: ${reason}` : ""}`;
    case "unreject":
      return "Candidate reapplied";
    case "candidate_rejected_for_job": {
      const at = clientName ? ` at ${clientName}` : "";
      return `Rejected for ${jobTitle ?? "a job"}${at}`;
    }
    case "candidate_unrejected_for_job": {
      const at = clientName ? ` at ${clientName}` : "";
      return `Reapplied to ${jobTitle ?? "a job"}${at}`;
    }
    case "job_source_posting_saved": {
      const sourceUrl = readActivityString(meta, "sourceUrl");
      const titleHead = jobTitle ?? "this job";
      return `Source posting saved: ${titleHead}${sourceUrl ? ` (${sourceUrl})` : ""}`;
    }
    case "contact_removed": {
      const contactName = readActivityString(meta, "contactName");
      return `Contact removed${contactName ? `: ${contactName}` : ""}`;
    }
    case "job_description_generated":
      return `Job description generated${jobTitle ? ` for ${jobTitle}` : ""}`;
    case "client_released":
      // Written by the client-release cron (Step 5). The exact wording
      // is stashed in metadata so the renderer stays in lockstep with
      // the cron; the constant is a safety fallback.
      return readActivityString(meta, "message") ?? "Client released to available - no activity in 60 days.";
    default:
      return titleize(actionType);
  }
}

function titleize(s: string): string {
  return s
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
