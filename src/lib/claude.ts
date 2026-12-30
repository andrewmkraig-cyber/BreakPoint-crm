import Anthropic from "@anthropic-ai/sdk";
import { normalizeToE164 } from "@/lib/rf-payload-shapes";
import {
  stripMarkdownToPlain as stripMarkdownToPlainImpl,
  stripBannedDashes,
} from "@/lib/markdown-to-plain";
import {
  fetchLinkedInProfileMetadata,
  formatLinkedInMetadataForPrompt,
} from "@/lib/linkedin-profile-metadata";
import {
  extractDocxText,
  LEGACY_DOC_MIME,
  looksLikeDocx,
} from "@/lib/resume-text";
import { formatLocation, normalizeUsState } from "@/lib/utils";

export { DOCX_UNPARSEABLE_PREFIX, extractDocxText } from "@/lib/resume-text";

// Strip any residual markdown Claude may emit even when instructed not to.
// Implementation lives in @/lib/markdown-to-plain so client-side modules
// (merge-fields.ts and friends) can call it without pulling the Anthropic
// SDK into the browser bundle. Re-exported here so existing callers keep
// working unchanged.
export const stripMarkdownToPlain = stripMarkdownToPlainImpl;

// Sonnet 5.5 — single shared model across every Claude caller in Ace
// (lib/claude generators, /api/mail/ai-compose, /api/email/edit-with-
// claude, /api/calls/summary, /api/ai-workspace, clients/new actions).
// Request-shape rules on this model (all 400 if violated):
//   - no temperature/top_p/top_k, no budget_tokens, no assistant prefill
//   - no forced tool_choice ({type:"tool"|"any"}) — use auto + strict
//   - thinking runs by default when omitted; the only "off" setting is
//     thinking: {type:"between_tools"} ({type:"disabled"} is rejected)
// max_tokens covers thinking + answer, so small-budget calls that want
// a plain answer set between_tools explicitly.
export const CLAUDE_MODEL = "claude-sonnet-5-5";

// Every non-streaming caller runs its response through this before using
// the text. A reply that stopped on max_tokens is half an answer: an
// unclosed header, a JSON object with no closing brace, a submittal with
// its sections missing. It must never reach the user as if it were whole
// (Nicole Zhang's submittal, 2026-10-21). Throw, so the surface shows an
// error and the recruiter retries, instead of pasting a fragment.
export function assertClaudeFinished(
  response: { stop_reason: string | null },
  what: string,
): void {
  if (response.stop_reason === "max_tokens") {
    throw new Error(
      `Claude ran out of room before finishing ${what}. Try again; if it repeats, shorten the input.`,
    );
  }
}

let cached: Anthropic | null = null;

export function getClaude(): Anthropic {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local and to the Vercel project environment.",
    );
  }
  if (!cached) cached = new Anthropic({ apiKey: key });
  return cached;
}

export type BenefitsAttachment = {
  filename: string;
  mimeType: string;
  data: Buffer;
};

export type ParsedExperience = {
  designation: string | null;
  organization: string | null;
  from_year: number | null;
  to_year: number | null;
  description: string | null;
};

export type ParsedEducation = {
  school: string | null;
  degree: string | null;
  from_year: number | null;
  to_year: number | null;
  description: string | null;
};

export type ParsedCandidate = {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  current_designation: string | null;
  current_organization: string | null;
  location: string | null;
  zip: string | null;
  linkedin_profile: string | null;
  skills: string[];
  notes: string | null;
  experience: ParsedExperience[];
  education: ParsedEducation[];
};

const EMPTY_CANDIDATE: ParsedCandidate = {
  first_name: null,
  last_name: null,
  email: null,
  phone: null,
  current_designation: null,
  current_organization: null,
  location: null,
  zip: null,
  linkedin_profile: null,
  skills: [],
  notes: null,
  experience: [],
  education: [],
};

// Parses a resume PDF and/or a pasted chunk of text (LinkedIn profile text,
// recruiter notes) into structured candidate fields for editing in the UI.
// LinkedIn URL is passed through so we can echo it into the final record. When
// LinkedIn exposes public profile metadata to an anonymous server fetch, we add
// that metadata as a parse source; pasted profile text / resumes still carry
// the richer fields LinkedIn hides from the public page.
export async function parseCandidateFields(params: {
  resume?: { filename: string; mimeType: string; data: Buffer };
  pastedText?: string;
  linkedinUrl?: string;
}): Promise<ParsedCandidate> {
  const resume = params.resume;
  const pasted = (params.pastedText ?? "").trim();
  const linkedinUrl = (params.linkedinUrl ?? "").trim();
  const linkedinMetadata = linkedinUrl ? await fetchLinkedInProfileMetadata(linkedinUrl) : null;

  if (!resume && !pasted && !linkedinUrl) {
    throw new Error("Upload a resume, paste profile text, or enter a LinkedIn URL first.");
  }

  const anthropic = getClaude();
  const content: Anthropic.Messages.ContentBlockParam[] = [];

  if (resume) {
    if (resume.mimeType === "application/pdf") {
      content.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: resume.data.toString("base64"),
        },
        title: resume.filename,
      });
    } else if (looksLikeDocx(resume.filename, resume.mimeType)) {
      // .docx is a zip — toString("utf-8") yields binary garbage Claude can't
      // parse. Extract real text via mammoth first.
      const docText = await extractDocxText(resume.data);
      if (!docText.trim()) {
        throw new Error("Couldn't read any text from the Word document. Try exporting it as a PDF and re-uploading.");
      }
      content.push({
        type: "text",
        text: `--- Resume (${resume.filename}) ---\n${docText.slice(0, 80_000)}`,
      });
    } else if (resume.mimeType === LEGACY_DOC_MIME || resume.filename.toLowerCase().endsWith(".doc")) {
      throw new Error("Legacy .doc files aren't supported. Save the file as .docx or export to PDF and retry.");
    } else {
      content.push({
        type: "text",
        text: `--- Resume (${resume.filename}) ---\n${resume.data.toString("utf-8").slice(0, 80_000)}`,
      });
    }
  }

  if (pasted) {
    content.push({
      type: "text",
      text: `--- Pasted profile / notes ---\n${pasted}`,
    });
  }

  if (linkedinMetadata) {
    content.push({
      type: "text",
      text: formatLinkedInMetadataForPrompt(linkedinMetadata),
    });
  }

  if (linkedinUrl) {
    content.push({
      type: "text",
      text:
        `--- LinkedIn URL ---\n${linkedinUrl}\n` +
        "Store this URL. If no fetched LinkedIn metadata block is present, do not infer employer, title, or location from the URL slug alone.",
    });
  }

  content.push({
    type: "text",
    text:
      "Extract candidate fields from the source above. Return ONLY a JSON object with this exact shape - no prose, no markdown fences, no preamble:\n" +
      "{\n" +
      '  "first_name": string|null,\n' +
      '  "last_name": string|null,\n' +
      '  "email": string|null,\n' +
      '  "phone": string|null,\n' +
      '  "current_designation": string|null,\n' +
      '  "current_organization": string|null,\n' +
      '  "location": string|null,\n' +
      '  "zip": string|null,\n' +
      '  "linkedin_profile": string|null,\n' +
      '  "skills": string[],\n' +
      '  "notes": string|null,\n' +
      '  "experience": [ { "designation": string|null, "organization": string|null, "from_year": number|null, "to_year": number|null, "description": string|null } ],\n' +
      '  "education":  [ { "school": string|null, "degree": string|null, "from_year": number|null, "to_year": number|null, "description": string|null } ]\n' +
      "}\n\n" +
      "Rules:\n" +
      "- Use null (not empty string) for any field not present in the source.\n" +
      "- 'current_designation' is the candidate's present job title; 'current_organization' is their present employer. A role is 'current' if its end date is 'Current', 'Present', 'Now', or blank - those all mean the candidate is still there. Prefer the most recent role explicitly marked 'Current'/'Present'/blank end date. If no role is explicitly current, use the most recent dated role. These MUST be non-empty whenever the resume lists any work history at all - never return '' here, use null only if the resume has zero work experience.\n" +
      "- 'location' should be 'City, ST ZIP' if US and a ZIP is present, 'City, ST' if no ZIP is present, otherwise 'City, Country'.\n" +
      "- 'zip' is the 5-digit US ZIP code if one is explicitly present in the source. If a ZIP+4 is present, return only the first 5 digits. Return null when no ZIP is present.\n" +
      "- If a LinkedIn public metadata block is present, use its visible employer and location exactly as shown. Do not invent a current title when LinkedIn masks or omits the title.\n" +
      "- 'phone' keep the digits and country code as given; don't reformat.\n" +
      "- 'skills' is a deduplicated array of 4 to 10 hard skills directly relevant to the candidate's current role, industry, and recent experience. Use the resume's current_designation, current_organization, and most recent roles to judge relevance. INCLUDE: tools, software, certifications, technical methods, regulations, and domain expertise that match the candidate's profession (e.g. for an accountant: 'GAAP', 'QuickBooks', 'Tax Preparation', 'Financial Modeling', 'Audit', 'CPA'). EXCLUDE soft skills, hobbies, volunteer activities, generic interests, and anything unrelated to the candidate's professional field (e.g. NEVER include 'Swim', 'Jewelry Making', 'Lifeguard', 'Shopping Experience', 'Customer Service' for an accounting candidate). Hard cap: return no more than 10. If the resume lists 40, you filter down to the 10 most role-relevant before returning. If fewer than 4 truly relevant skills exist, return what you have (never pad with junk).\n" +
      "- If the only source is LinkedIn public metadata, skills must come only from visible certifications / skills in that metadata. Do not infer extra domain skills from employer or certification.\n" +
      "- Credentials/certifications visible in a LinkedIn display name, such as CPA, belong in skills, not in first_name or last_name.\n" +
      "- 'linkedin_profile' is the full URL if one is present in the source. If only a LinkedIn URL was provided as input, echo it here.\n" +
      "- 'notes' is a short (2–4 sentence) summary of the candidate's experience highlights. Null if nothing notable.\n" +
      "- 'experience' is every work/job role found on the resume, most-recent-first. 'from_year' and 'to_year' are 4-digit years; if the role is still current set 'to_year' to null (do NOT write 'Current'/'Present'/'Now'). 'description' is a 1–3 sentence summary of that role (bullet-flattened). Return [] if no experience found.\n" +
      "- 'education' is every education entry found on the resume, most-recent-first. Same year rules. 'degree' examples: 'BS Computer Science', 'MBA', 'BA Economics'. Return [] if no education found.\n" +
      "- Never invent data. If a field is uncertain or missing, return null.",
  });

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    // Structured extraction wants the whole budget for the JSON answer, not
    // for thinking (same gap as the submittal writeup, fixed 2026-10-21).
    thinking: { type: "between_tools" },
    system:
      "You extract candidate fields from resumes and profiles for a recruiting CRM. " +
      "You return strict JSON matching the schema the user provides. You never fabricate fields. " +
      "If a source is empty or unreadable, return the schema with all fields set to null (and skills: []).",
    messages: [{ role: "user", content }],
  });
  assertClaudeFinished(response, "the resume extraction");

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  const parsed = safeParseJSON(text);
  if (!parsed) {
    // eslint-disable-next-line no-console
    console.error("[parseCandidateFields] Claude returned non-JSON response. Raw text:", text.slice(0, 2000));
    throw new Error("Claude didn't return valid JSON. Try again, or paste the profile text into the notes field manually.");
  }

  // Verbose audit log — this is what shows up in Vercel runtime logs so we
  // can diagnose "why didn't current_designation populate" when a recruiter
  // reports a miss-parse. Trim the raw blocks so the log line stays under
  // Vercel's per-line cap.
  // eslint-disable-next-line no-console
  console.log(
    "[parseCandidateFields] Claude raw response (first 1500 chars):",
    text.slice(0, 1500),
  );
  // eslint-disable-next-line no-console
  console.log("[parseCandidateFields] parsed JSON:", {
    first_name: parsed.first_name ?? null,
    last_name: parsed.last_name ?? null,
    email: parsed.email ?? null,
    current_designation: parsed.current_designation ?? null,
    current_organization: parsed.current_organization ?? null,
    location: parsed.location ?? null,
    zip: parsed.zip ?? null,
    experienceCount: Array.isArray(parsed.experience) ? parsed.experience.length : 0,
    educationCount: Array.isArray(parsed.education) ? parsed.education.length : 0,
    skillsCount: Array.isArray(parsed.skills) ? parsed.skills.length : 0,
  });

  const experience = normalizeExperience(parsed.experience);
  // Claude is asked to always fill current_designation/current_organization
  // when any experience row is present, but in practice it sometimes
  // returns "" or omits them. Coerce "" → null up-front so consumers can
  // reliably fall through to the first experience row via `??`. Then if
  // nulls remain and experience has a "current" role (to_year === null,
  // i.e. still there), backfill from that row so the caller never has to
  // re-derive it. A "current" role is preferred over the most-recent
  // dated role — Sidney's "North Canton City Schools · August 2022-Current"
  // is an active role even though a past dated role might sort first in
  // some layouts.
  const currentRole =
    experience.find((r) => r.to_year == null && (r.designation || r.organization)) ??
    experience[0] ??
    null;
  const rawDesignation = toStringOrNull(parsed.current_designation);
  const rawOrganization = toStringOrNull(parsed.current_organization);
  const finalDesignation = rawDesignation ?? currentRole?.designation ?? null;
  const finalOrganization =
    rawOrganization ?? currentRole?.organization ?? linkedinMetadata?.currentOrganization ?? null;
  const parsedSkills = Array.isArray(parsed.skills)
    ? parsed.skills.filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const isLinkedInMetadataOnly = Boolean(linkedinMetadata && !resume && !pasted);
  const finalSkills = (
    isLinkedInMetadataOnly
      ? linkedinMetadata?.skills ?? []
      : mergeSkillLists(parsedSkills, linkedinMetadata?.skills ?? [])
  ).slice(0, 10);
  const metadataNote =
    linkedinMetadata?.summary ? `Public LinkedIn metadata: ${linkedinMetadata.summary}.` : null;
  const finalLocation =
    isLinkedInMetadataOnly
      ? linkedinMetadata?.location ?? toStringOrNull(parsed.location)
      : toStringOrNull(parsed.location) ?? linkedinMetadata?.location ?? null;
  const finalZip = normalizeUsZip(parsed.zip);
  const finalNotes =
    isLinkedInMetadataOnly
      ? metadataNote ?? toStringOrNull(parsed.notes)
      : toStringOrNull(parsed.notes) ?? metadataNote;
  // eslint-disable-next-line no-console
  console.log("[parseCandidateFields] backfill result:", {
    rawDesignation,
    rawOrganization,
    currentRoleDesignation: currentRole?.designation ?? null,
    currentRoleOrganization: currentRole?.organization ?? null,
    finalDesignation,
    finalOrganization,
    linkedinMetadataOrganization: linkedinMetadata?.currentOrganization ?? null,
    linkedinMetadataLocation: linkedinMetadata?.location ?? null,
  });
  return {
    ...EMPTY_CANDIDATE,
    ...parsed,
    first_name: toStringOrNull(parsed.first_name) ?? linkedinMetadata?.firstName ?? null,
    last_name: cleanNameCredentialSuffix(toStringOrNull(parsed.last_name)) ?? linkedinMetadata?.lastName ?? null,
    phone: normalizeToE164(parsed.phone),
    current_designation: finalDesignation,
    current_organization: finalOrganization,
    location: finalLocation ?? null,
    zip: finalZip,
    // Belt-and-suspenders cap at 10 in case Claude ignores the prompt's hard
    // cap. Skills like "Swim" / "Jewelry Making" on an accountant's resume
    // get filtered upstream by the role-relevance prompt rule; this slice
    // guarantees we never write more than 10 skills to the DB regardless.
    skills: finalSkills,
    notes: finalNotes ?? null,
    linkedin_profile: parsed.linkedin_profile ?? linkedinUrl ?? null,
    experience,
    education: normalizeEducation(parsed.education),
  };
}

function toYearOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    const y = Math.trunc(v);
    return y > 1900 && y < 2100 ? y : null;
  }
  if (typeof v === "string") {
    const n = parseInt(v.trim(), 10);
    if (Number.isFinite(n) && n > 1900 && n < 2100) return n;
  }
  return null;
}

function toStringOrNull(v: unknown): string | null {
  if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

function normalizeUsZip(v: unknown): string | null {
  const raw = toStringOrNull(v);
  if (!raw) return null;
  const match = raw.match(/\b(\d{5})(?:-\d{4})?\b/);
  return match?.[1] ?? null;
}

function mergeSkillLists(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const skill = raw.trim();
      if (!skill) continue;
      const key = skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(skill);
    }
  }
  return out;
}

function cleanNameCredentialSuffix(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/,?\s+(CPA|CFA|MBA|EA|CMA|CIA|CISA|PMP|PHR|SPHR|SHRM-CP|SHRM-SCP|JD|ESQ\.?)\.?\s*$/i, "")
    .replace(/,\s*$/, "")
    .trim();
  return cleaned || null;
}

function normalizeExperience(raw: unknown): ParsedExperience[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((e): ParsedExperience | null => {
      if (!e || typeof e !== "object") return null;
      const r = e as Record<string, unknown>;
      const designation = toStringOrNull(r.designation ?? r.title);
      const organization = toStringOrNull(r.organization ?? r.company ?? r.employer);
      if (!designation && !organization) return null;
      return {
        designation,
        organization,
        from_year: toYearOrNull(r.from_year ?? r.start_year ?? r.start),
        to_year: toYearOrNull(r.to_year ?? r.end_year ?? r.end),
        description: toStringOrNull(r.description ?? r.summary),
      };
    })
    .filter((x): x is ParsedExperience => x !== null)
    .slice(0, 15);
}

function normalizeEducation(raw: unknown): ParsedEducation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((e): ParsedEducation | null => {
      if (!e || typeof e !== "object") return null;
      const r = e as Record<string, unknown>;
      const school = toStringOrNull(r.school ?? r.institution ?? r.university);
      const degree = toStringOrNull(r.degree ?? r.qualification);
      if (!school && !degree) return null;
      return {
        school,
        degree,
        from_year: toYearOrNull(r.from_year ?? r.start_year ?? r.start),
        to_year: toYearOrNull(r.to_year ?? r.end_year ?? r.end ?? r.graduation_year),
        description: toStringOrNull(r.description ?? r.notes),
      };
    })
    .filter((x): x is ParsedEducation => x !== null)
    .slice(0, 10);
}

function safeParseJSON(raw: string): Partial<ParsedCandidate> | null {
  const tryParse = (s: string): Partial<ParsedCandidate> | null => {
    try {
      return JSON.parse(s) as Partial<ParsedCandidate>;
    } catch {
      return null;
    }
  };
  const direct = tryParse(raw);
  if (direct) return direct;
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  return tryParse(match[0]);
}

// Extract and summarize the key terms of a placement fee agreement. PDF-only
// for now — .doc/.docx binaries aren't natively readable by Claude without
// server-side text extraction, which we'll add if it becomes a blocker.
// Structured fields pulled from the agreement alongside the markdown summary.
// Each is null when the document doesn't clearly state it / Claude can't tell —
// callers MUST treat null as "omit", never as a guessed default. The agreement
// DATE is intentionally not here: callers use the upload date for that.
export type AgreementExtraction = {
  // true = appears executed/signed, false = appears to be an unsigned
  // draft/template, null = can't tell.
  signed: boolean | null;
  // Direct-hire conversion/placement fee as a number (e.g. 20 for "20%"),
  // null when not clearly stated. Never guessed.
  feePercent: number | null;
  // Payable window in days ("Net 10" / "payable within 10 days" → 10, "due on
  // receipt" → 0). Null when the document doesn't state one. Feeds
  // Client.paymentTermsDays, which seeds every invoice's terms + due date.
  paymentTermsDays: number | null;
};

// Marker that separates the human-facing markdown summary from the machine
// JSON tail in Claude's response. Chosen so it can't collide with agreement
// prose or a markdown bullet.
const AGREEMENT_FIELDS_MARKER = "===FIELDS_JSON===";

function parseAgreementExtraction(jsonTail: string): AgreementExtraction {
  const empty: AgreementExtraction = { signed: null, feePercent: null, paymentTermsDays: null };
  // Strip any accidental code fences, then grab the first {...} block.
  const cleaned = jsonTail.replace(/```json|```/gi, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return empty;
  try {
    const raw = JSON.parse(match[0]) as {
      signed?: unknown;
      feePercent?: unknown;
      paymentTermsDays?: unknown;
    };
    const signed = typeof raw.signed === "boolean" ? raw.signed : null;
    const feePercent =
      typeof raw.feePercent === "number" && Number.isFinite(raw.feePercent)
        ? raw.feePercent
        : null;
    // Day counts are whole and non-negative; anything else is a misread and
    // reads as "not stated" rather than a guessed payable window.
    const paymentTermsDays =
      typeof raw.paymentTermsDays === "number" &&
      Number.isFinite(raw.paymentTermsDays) &&
      raw.paymentTermsDays >= 0
        ? Math.trunc(raw.paymentTermsDays)
        : null;
    return { signed, feePercent, paymentTermsDays };
  } catch {
    return empty;
  }
}

export async function summarizeAgreementTerms(params: {
  filename: string;
  mimeType: string;
  data: Buffer;
}): Promise<{ summary: string; extracted: AgreementExtraction }> {
  if (params.mimeType !== "application/pdf") {
    throw new Error("Only PDF agreements can be auto-summarized right now. Re-upload as PDF to use this.");
  }

  const anthropic = getClaude();

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    // Adaptive thinking is billed against max_tokens; the ceiling covers
    // thinking plus the full bullet list plus the JSON tail.
    max_tokens: 4000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    system:
      "You extract key commercial terms from recruiting / placement fee agreements. You are precise and conservative - " +
      "you never invent numbers or clauses, and if a term isn't present you write 'Not specified.'",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "document",
            source: {
              type: "base64",
              media_type: "application/pdf",
              data: params.data.toString("base64"),
            },
            title: params.filename,
          },
          {
            type: "text",
            text:
              "Extract the key commercial terms from this placement / recruiting fee agreement. " +
              "Output ONLY a GitHub-flavored markdown bulleted list - no intro, no summary paragraph, no trailing commentary, no code fences. " +
              "Each line is a markdown list item in the form `- **Label:** value` - a hyphen + space bullet, the label bolded with double asterisks, then the value in plain text. One term per line. " +
              "Keep values short and factual (numbers, percentages, day counts, state names). " +
              "If a term isn't stated in the document, write the value as 'Not specified.' - never guess.\n\n" +
              "Produce these bullets, in this order (skip any that aren't in the doc except the six core ones which always appear):\n" +
              "- **Fee Percentage:** (percentage + base - e.g. '25% of first-year base salary')\n" +
              "- **Payment Terms:** (e.g. 'Net 15 from start date')\n" +
              "- **Guarantee Period:** (e.g. '90 days, prorated replacement')\n" +
              "- **Minimum Fee:** (dollar amount, or 'None')\n" +
              "- **Candidate Ownership Period:** (e.g. '12 months from introduction')\n" +
              "- **Governing Law:** (state/jurisdiction)\n" +
              "- **{Other term label}:** (add a bullet for any other notable/custom term - indemnification cap, arbitration, non-solicit scope, background-check responsibility, etc. One bullet per term. Omit if nothing else is notable.)\n\n" +
              "After the markdown bullets, and ONLY after them, output a line containing exactly " +
              AGREEMENT_FIELDS_MARKER +
              " and then a single minified JSON object (no code fences, nothing after it) with exactly these keys:\n" +
              '- "signed": true if the document appears executed/signed (a completed signature block, dated signatures, DocuSign/e-sign certificate or envelope id, initials on each page), false if it is clearly an unsigned draft/template/blank form, or null if you cannot tell.\n' +
              '- "feePercent": the direct-hire / permanent placement conversion fee as a NUMBER only (e.g. 20 for "20%"). Use null if the document does not clearly state a single direct-hire fee percentage. NEVER guess a percentage that is not explicitly written in the document.\n' +
              '- "paymentTermsDays": the invoice payable window as a whole NUMBER of days (e.g. 10 for "Net 10" / "payable within ten (10) days", 0 for "due upon receipt"). Use null if the document does not state one. NEVER guess.\n' +
              "The markdown summary above must be exactly what it would be without this JSON request - do not change it.",
          },
        ],
      },
    ],
  });

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("Claude returned no summary. Try again or check the PDF is readable.");
  assertClaudeFinished(response, "the agreement summary");

  // Split the human-facing markdown summary from the JSON tail. Everything
  // BEFORE the marker is the summary the user sees - byte-for-byte the same
  // bullets the un-extended prompt produced; the JSON tail never reaches the
  // UI. If the marker is absent (older behavior / model omitted it), the whole
  // response is the summary and extraction falls back to all-null.
  const markerIdx = text.indexOf(AGREEMENT_FIELDS_MARKER);
  const summaryRaw = markerIdx >= 0 ? text.slice(0, markerIdx).trim() : text;
  const jsonTail = markerIdx >= 0 ? text.slice(markerIdx + AGREEMENT_FIELDS_MARKER.length) : "";
  const extracted = parseAgreementExtraction(jsonTail);

  // Keep the markdown bullets intact (MarkdownProse renders `- **Label:** value`
  // as a clean bold-labeled bullet list); only strip the banned em/en dashes.
  // Running stripMarkdownToPlain here was the regression - it flattened the
  // bullets to "•" lines joined by single newlines, which the markdown renderer
  // then collapsed into one run-together paragraph.
  return { summary: stripBannedDashes(summaryRaw), extracted };
}

// Takes an uploaded job description (PDF / DOCX / pasted text) and produces
// an anonymous BreakPoint-formatted JD as GitHub-flavored markdown. Mirrors
// the format spec used by the /api/jobs/generate-jd route (Path A) so the
// downstream ReactMarkdown renderer on the JD tab and the /jobs/new preview
// can share styling. Output structure:
//
//   ## A Bit About Us
//   (paragraph)
//
//   ## Why Join Us
//   - bullet
//
//   ## Job Details
//
//   ### Key Responsibilities and Duties
//   - bullet
//
//   ### You Should Have Most of the Following
//   - bullet
//
//   ### Nice to Have    (optional — omitted entirely if the source has none)
//   - bullet
//
// Top-level sections use '## ', sub-sections under Job Details use '### ',
// bullets use '- ' (hyphen + space). No preamble before the first heading,
// no trailing sign-off after the final bullet.
export async function generateJobDescription(params: {
  sourceFile?: { filename: string; mimeType: string; data: Buffer };
  sourceText?: string;
  jobTitle?: string;
}): Promise<string> {
  const anthropic = getClaude();
  const pasted = (params.sourceText ?? "").trim();
  const file = params.sourceFile;
  if (!file && !pasted) {
    throw new Error("Upload a JD file or paste some source text to generate from.");
  }

  const content: Anthropic.Messages.ContentBlockParam[] = [];

  if (file) {
    if (file.mimeType === "application/pdf") {
      content.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: file.data.toString("base64"),
        },
        title: file.filename,
      });
    } else if (looksLikeDocx(file.filename, file.mimeType)) {
      // Extract real text from the .docx zip rather than sending raw binary.
      const docText = await extractDocxText(file.data);
      if (!docText.trim()) {
        throw new Error("Couldn't read any text from the Word document. Try exporting it as a PDF and re-uploading.");
      }
      content.push({
        type: "text",
        text: `--- File: ${file.filename} ---\n${docText.slice(0, 80_000)}`,
      });
    } else if (file.mimeType === LEGACY_DOC_MIME || file.filename.toLowerCase().endsWith(".doc")) {
      throw new Error("Legacy .doc files aren't supported. Save the file as .docx or export to PDF and retry.");
    } else {
      const maybeText = file.data.toString("utf-8");
      content.push({
        type: "text",
        text: `--- File: ${file.filename} ---\n${maybeText.slice(0, 80_000)}`,
      });
    }
  }

  if (pasted) {
    content.push({
      type: "text",
      text: `--- Pasted source ---\n${pasted}`,
    });
  }

  const titleHint = params.jobTitle?.trim() ? `\nJob title (for reference): ${params.jobTitle.trim()}` : "";

  content.push({
    type: "text",
    text:
      "Reformat the source above into an anonymous BreakPoint Talent job description, as GitHub-flavored markdown. " +
      "Strip any client name, logos, recruiter names, email addresses, and phone numbers." +
      titleHint +
      "\n\n" +
      "Output MUST follow this EXACT structure, in this order, with the literal section titles shown. " +
      "Top-level sections use '## ' (H2). Sub-sections under Job Details use '### ' (H3). Bullets use '- ' (hyphen + space). " +
      "No preamble before the first '## A Bit About Us'. No trailing sign-off after the final bullet.\n\n" +
      "## A Bit About Us\n" +
      "<2 to 4 sentence paragraph describing the company in generic terms - industry, size, stage, mission. Neutral phrasing like 'Our client is…' or 'The team is…'. No client name. No fabrication.>\n\n" +
      "## Why Join Us\n" +
      "- <selling point>\n" +
      "- <selling point>\n" +
      "- <selling point>\n" +
      "- <selling point>\n" +
      "(4 to 7 bullets - growth, team, mission, comp, culture, remote/hybrid, etc. Skip topics the source does not support - never fabricate.)\n\n" +
      "## Job Details\n" +
      "(No body copy directly under this header - only the sub-sections below.)\n\n" +
      "### Key Responsibilities and Duties\n" +
      "- <verb-led responsibility>\n" +
      "- <verb-led responsibility>\n" +
      "- <verb-led responsibility>\n" +
      "(5 to 10 bullets, concrete and day-to-day, pulled from the source.)\n\n" +
      "### You Should Have Most of the Following\n" +
      "- <qualification / skill / experience>\n" +
      "- <qualification / skill / experience>\n" +
      "- <qualification / skill / experience>\n" +
      "(5 to 10 bullets - hard requirements: years, certifications, core skills.)\n\n" +
      "### Nice to Have\n" +
      "- <optional qualification>\n" +
      "OMIT this entire sub-section (heading and all) if no preferred / nice-to-have items are present in the source - do not write 'None' or 'N/A'.\n\n" +
      "Never mention 'BreakPoint' or 'the recruiter' in the body. Confident, concise recruiter voice.",
  });

  const system =
    "You are BreakPoint Talent's recruiter copy assistant. You turn client-supplied job descriptions into polished, anonymous candidate-facing write-ups in the BreakPoint voice - professional, recruiter-friendly, never cheesy. " +
    "Output is GitHub-flavored markdown.\n\n" +
    "MARKDOWN HEADING RULES (these are non-negotiable):\n" +
    "- The top-level sections 'A Bit About Us', 'Why Join Us', and 'Job Details' MUST each start with '## ' (two hash characters plus a space).\n" +
    "- The sub-sections under Job Details - 'Key Responsibilities and Duties', 'You Should Have Most of the Following', and 'Nice to Have' (when present) - MUST each start with '### ' (three hash characters plus a space).\n" +
    "- NEVER omit the '## ' prefix on a top-level section. NEVER use '### ' for a top-level section. NEVER use '## ' for a sub-section.\n" +
    "- NEVER use plain text (e.g. 'Job Details' on its own line, or 'Job Details:'). The heading must always be a markdown heading.\n" +
    "- Use the EXACT section titles shown above - do not paraphrase to 'About Us' / 'What you'll do' / etc.\n" +
    "- Bullets always use '- ' (hyphen + space). Never '•'. Never '*'. Never '1.'.\n" +
    "- No preamble before the first heading. No sign-off after the final bullet.\n" +
    "- Do NOT use bold/italic emphasis on body copy. Do not add code fences. Do not add horizontal rules.\n" +
    "- NEVER use em dashes or en dashes. Use a comma, colon, parentheses, or period instead.\n" +
    "- Never fabricate compensation, benefits, or details that aren't in the source. " +
    "Every response must contain all five required headers: 'A Bit About Us', 'Why Join Us', 'Job Details', 'Key Responsibilities and Duties', AND 'You Should Have Most of the Following'.";

  async function runOnce(messages: Anthropic.Messages.MessageParam[]): Promise<string> {
    const response = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      // Thinking is billed against this; a full five-section JD plus
      // reasoning needs the headroom.
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      system,
      messages,
    });
    assertClaudeFinished(response, "the job description");
    const raw = response.content
      .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    // JD is stored as markdown so the JD preview can render H2/H3 hierarchy.
    // Merge-field resolvers ([Job Description] / {{job.description}}) strip
    // the markdown back to plain text on email send.
    return raw;
  }

  const firstPass = await runOnce([{ role: "user", content }]);
  if (!firstPass) throw new Error("Claude returned no description. Try again with cleaner source material.");

  const missing = missingRequiredJdHeaders(firstPass);
  if (missing.length === 0) return firstPass;

  // Retry once if required headers didn't make it. Include the first pass as
  // assistant prior context and call out the missing pieces explicitly.
  const retryContent: Anthropic.Messages.ContentBlockParam[] = [
    {
      type: "text",
      text:
        "The previous draft is missing these required section headers: " +
        missing.join(", ") +
        ". " +
        "Please produce the full JD again with ALL required sections present, as GitHub-flavored markdown: every top-level section starts with '## ', every sub-section under Job Details starts with '### ', every bullet starts with '- ' (hyphen + space). " +
        "Keep the structure: ## A Bit About Us, ## Why Join Us, ## Job Details (containing ### Key Responsibilities and Duties AND ### You Should Have Most of the Following).",
    },
  ];
  const secondPass = await runOnce([
    { role: "user", content },
    { role: "assistant", content: firstPass },
    { role: "user", content: retryContent },
  ]);
  return secondPass || firstPass;
}

export type ExtractedJdFields = {
  title?: string;
  // Composed free-form location (e.g. "Florence, KY 41042"). Kept for
  // callers that render a single location string.
  location?: string;
  // Structured location parts so the /jobs/new form can fill City /
  // State / Zip inputs separately for downstream search filtering.
  city?: string;
  state?: string;
  zip?: string;
  salaryLow?: number;
  salaryHigh?: number;
  salaryType?: "SALARY" | "HOURLY";
};

// Lightweight follow-up extractor that runs after generateJobDescription
// produces the markdown JD. The /jobs/new form auto-fills empty Job Title /
// Location / Salary Low / Salary High inputs (and flips the Salary Type
// dropdown when an hourly rate is detected) from whatever Claude can find
// in the generated text. Best-effort — callers ignore failures silently.
export async function extractJobFieldsFromGeneratedJd(markdown: string): Promise<ExtractedJdFields> {
  const text = (markdown ?? "").trim();
  if (!text) return {};

  const anthropic = getClaude();
  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 400,
    thinking: { type: "between_tools" },
    system:
      "You extract structured fields from a job description for a recruiting CRM. " +
      "Return STRICT JSON only - no prose, no markdown fences. Never invent values.",
    messages: [
      {
        role: "user",
        content:
          "Extract the following fields from this job description. Return strict JSON only, no markdown, no explanation. Omit any field you are not confident about.\n\n" +
          "Fields:\n" +
          "- title: string - the job title\n" +
          "- location: string - the single most specific location mentioned. Prefer a format like 'Florence, KY' or 'Florence, KY 41042' over region descriptions like 'Cincinnati/Northern Kentucky'. If a commute requirement lists a specific city/zip, use that.\n" +
          "- city: string - just the city name (e.g. 'Florence'). Omit if no specific city is mentioned.\n" +
          "- state: string - the 2-letter abbreviation if US (e.g. 'KY'), or the full state/province name otherwise. Omit if no specific state is mentioned.\n" +
          "- zip: string - the 5-digit US postal code if present (e.g. '41042'). Omit otherwise.\n" +
          "- salaryLow: number - the lower bound of compensation, in dollars. If hourly, convert to the hourly rate as a number (e.g. 20 for $20/hr).\n" +
          "- salaryHigh: number - the upper bound of compensation, in dollars. If hourly, use the hourly rate.\n" +
          "- salaryType: string - either 'SALARY' or 'HOURLY'. Use 'HOURLY' if the compensation is described as per hour, /hr, hourly, or an hourly rate. Use 'SALARY' if annual or salaried.\n\n" +
          "=== Job Description ===\n" +
          text.slice(0, 50_000),
      },
    ],
  });
  assertClaudeFinished(response, "the job fields");

  const raw = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  const parsed = safeExtractJson(raw);
  if (!parsed) return {};

  const fields: ExtractedJdFields = {};
  if (typeof parsed.title === "string" && parsed.title.trim()) fields.title = parsed.title.trim();
  if (typeof parsed.location === "string" && parsed.location.trim()) fields.location = parsed.location.trim();
  if (typeof parsed.city === "string" && parsed.city.trim()) fields.city = parsed.city.trim();
  if (typeof parsed.state === "string" && parsed.state.trim()) fields.state = parsed.state.trim();
  if (typeof parsed.zip === "string" && parsed.zip.trim()) fields.zip = parsed.zip.trim();
  if (typeof parsed.salaryLow === "number" && Number.isFinite(parsed.salaryLow) && parsed.salaryLow >= 0) {
    fields.salaryLow = parsed.salaryLow;
  }
  if (typeof parsed.salaryHigh === "number" && Number.isFinite(parsed.salaryHigh) && parsed.salaryHigh >= 0) {
    fields.salaryHigh = parsed.salaryHigh;
  }
  if (typeof parsed.salaryType === "string") {
    const st = parsed.salaryType.trim().toUpperCase();
    if (st === "HOURLY" || st === "SALARY") fields.salaryType = st;
  }
  return fields;
}

function safeExtractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(cleaned);
  if (direct) return direct;
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (!m) return null;
  return tryParse(m[0]);
}

const REQUIRED_JD_HEADERS = [
  "A Bit About Us",
  "Why Join Us",
  "Job Details",
  "Key Responsibilities and Duties",
  "You Should Have Most of the Following",
] as const;

// Exported so the create-job server action can detect a description that
// is NOT in canonical BreakPoint JD markdown (e.g. the raw parse-url
// extraction text left behind when the markdown reformat fell back, or
// raw text a recruiter pasted and saved without running Parse & Generate)
// and normalize it through generateJobDescription before persisting.
export function missingRequiredJdHeaders(text: string): string[] {
  const lower = text.toLowerCase();
  return REQUIRED_JD_HEADERS.filter((h) => !lower.includes(h.toLowerCase()));
}

// Total count of canonical JD section headers. Lets callers compare
// "how many headers are missing" against the full set without re-deriving
// the list.
export const REQUIRED_JD_HEADER_COUNT = REQUIRED_JD_HEADERS.length;

// Candidate submittal writeup for a specific job. Produces the exact
// BreakPoint format the recruiter pastes into the submittal email. Plain text
// only — no markdown — because it goes into a plain-text email body (the
// composer's textarea). Sections are fixed and lines under each header are
// short/scannable.
export type SubmittalInput = {
  candidate: {
    firstName: string;
    lastName: string;
    title: string;
    employer: string;
    location: string;
    skills: string[];
    experienceSummary: string;
    notes: string;
    expectedSalary: string;
    linkedin: string;
  };
  job: {
    title: string;
    clientName: string;
    locations?: string[];
    salaryRange?: string;
    employmentType?: string;
    jobType?: string;
    department?: string;
    experienceRange?: string;
    description?: string;
    customFields?: Array<{ name: string; value: string }>;
    internalNotes?: string;
  };
  clientContactFirstName?: string;
  // Full greeting line resolved by the composer from current To recipients,
  // e.g. "Hi Jane," / "Hi Jane and Tom," / "Hi Team,".
  clientGreeting?: string;
  callContext?: string;
  candidateContext?: string;
  recruiterInstructions?: string;
};

export type PublicAccountingSubmittalBulletsInput = {
  candidate: SubmittalInput["candidate"] & {
    educationSummary?: string;
  };
  job?: Partial<SubmittalInput["job"]>;
  callContext?: string;
  resume?: {
    filename: string;
    mimeType: string;
    data: Buffer;
  } | null;
};

// Defense against Claude occasionally ignoring the "no signature" prompt
// instruction and tacking a closing sign-off (e.g. "Best,\nAndrew Kraig\n
// BreakPoint Talent") onto the submittal body. That sign-off has no
// ACE_SIGNATURE_MARKER, so the send path's withSignature can't strip it and
// then appends the real signature on top — two stacked signatures, most
// visible in mobile HTML mail. We remove a trailing sign-off block here so
// the recruiter's real email signature is the only closing.
//
// Conservative by design: only fires when a known closing salutation sits on
// its own line near the end, immediately followed (after an optional comma)
// by a newline and a name/title block. Intentional call-to-action closers
// like "Let me know if you'd like to set up an interview this week." don't
// start with a salutation, so they're never touched.
const SUBMITTAL_SIGNOFF_RE =
  /\n+[ \t]*(?:Best regards|Best wishes|Best|Warmest regards|Warm regards|Warmly|Kindest regards|Kind regards|Regards|Thanks so much|Many thanks|Thank you|Thanks|Sincerely|Cheers|Talk soon|All the best|Respectfully)[ \t]*,?[ \t]*\n[\s\S]*$/i;

function stripTrailingSignOff(text: string): string {
  return text.replace(SUBMITTAL_SIGNOFF_RE, "").replace(/\s+$/, "");
}

function normalizeSubmittalGreeting(raw: string | null | undefined): string {
  const compact = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!compact) return "";
  return /[,.!?]$/.test(compact) ? compact : `${compact},`;
}

function forceOpeningGreeting(text: string, greeting: string): string {
  const cleanGreeting = normalizeSubmittalGreeting(greeting);
  const cleanText = text.trim();
  if (!cleanGreeting) return cleanText;
  if (!cleanText) return cleanGreeting;

  const lines = cleanText.split(/\r?\n/);
  const firstTextIndex = lines.findIndex((line) => line.trim().length > 0);
  if (firstTextIndex === -1) return cleanGreeting;

  const first = lines[firstTextIndex]!.trim();
  if (/^(hi|hello|dear)\b[^,\n]*(?:,|:)?$/i.test(first)) {
    lines[firstTextIndex] = cleanGreeting;
    return lines.join("\n").trim();
  }
  // "Hi there, Here is a candidate..." on one line: the model glued the
  // greeting to the opening sentence. Peel it off instead of stacking a
  // second greeting above it (Troy Smith, 2026-12-07).
  const glued = first.match(/^(?:hi|hello|dear)\b[^,:\n]{0,60}[,:]\s+(\S.*)$/i);
  if (glued) {
    lines.splice(firstTextIndex, 1, cleanGreeting, "", glued[1]!.trim());
    return lines.join("\n").trim();
  }
  return `${cleanGreeting}\n\n${cleanText}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// The five section headers the submittal prompt demands, in the exact
// `**Header:**` form the renderer turns into bold, plus the optional
// Reasons for Looking section that appears only when Andrew asks for it.
const SUBMITTAL_HEADER_RE_SRC =
  "\\*\\*(?:About [^*\\n]{1,40}|What [^*\\n]{1,30}Brings|Technically|Comp Target|Location|Reasons? for [Ll]ooking):\\*\\*";
// Headers that open a paragraph or a bullet list, so the copy after them
// starts on the next line. Comp Target and Location keep their value
// inline on purpose.
const SUBMITTAL_BLOCK_HEADER_RE_SRC =
  "\\*\\*(?:About [^*\\n]{1,40}|What [^*\\n]{1,30}Brings|Technically):\\*\\*";

// Puts the line breaks back when the model returns the whole submittal as
// one run of text. On 2026-12-07 a Troy Smith writeup came back with the
// greeting, every header and every dash bullet on a single line; the
// composer rendered it as one paragraph with literal " - " markers, and
// forceOpeningGreeting stacked a second "Hi there," on top. Every rule here
// only fires where a break is missing, so a well-formed reply passes
// through byte for byte.
export function normalizeSubmittalStructure(raw: string): string {
  let text = (raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return text;

  // Greeting glued to the opening sentence: "Hi there, Here is a candidate".
  text = text.replace(/^((?:hi|hello|dear)\b[^,:\n]{0,60}[,:])[ \t]+(?=\S)/i, "$1\n\n");

  // Every section header opens its own paragraph.
  text = text.replace(
    new RegExp(`([^\\n])[ \\t]*(${SUBMITTAL_HEADER_RE_SRC})`, "g"),
    (match, before: string, header: string) =>
      // A header-shaped bold label inside a bullet ("- **About X:**") is
      // the bullet's own text; leave it where it is.
      before === "-" || before === "\u2022" ? match : `${before}\n\n${header}`,
  );

  // Narrative headers end their line; the paragraph or list starts below.
  // Only a header that opens its line counts; "- **About X:** text" inside
  // a bullet is the bullet's label.
  text = text.replace(
    new RegExp(`(^|\\n)(${SUBMITTAL_BLOCK_HEADER_RE_SRC})[ \\t]+(?=\\S)`, "g"),
    "$1$2\n",
  );

  // A dash bullet glued to the end of the previous sentence or bullet.
  text = text.replace(/([.!?)])[ \t]+-[ \t]+(?=\S)/g, "$1\n- ");

  // The closing line stands alone.
  text = text.replace(/([^\n])[ \t]+(?=Let me know if you.?d like to set up an interview)/i, "$1\n\n");

  return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function forceSubmittalLocationPresentation(
  text: string,
  cityOnly: string,
  locationLineValue: string,
): string {
  const cleanText = text.trim();
  const cleanCity = cityOnly.trim();
  const cleanLocation = locationLineValue.trim() || cleanCity;
  if (!cleanText || !cleanLocation) return cleanText;

  const state =
    cleanCity && cleanLocation.startsWith(`${cleanCity},`)
      ? cleanLocation.slice(cleanCity.length + 1).trim()
      : "";
  const cityStateOutsideLocationRe =
    cleanCity && state
      ? new RegExp(`${escapeRegExp(cleanCity)}\\s*,?\\s+${escapeRegExp(state)}\\b`, "gi")
      : null;

  const lines = cleanText.split(/\r?\n/);
  let foundLocationLine = false;
  const next = lines.map((line) => {
    if (/^\s*(?:\*\*)?Location:(?:\*\*)?/i.test(line)) {
      foundLocationLine = true;
      return `**Location:** ${cleanLocation}`;
    }
    return cityStateOutsideLocationRe
      ? line.replace(cityStateOutsideLocationRe, cleanCity)
      : line;
  });

  if (!foundLocationLine) {
    const closingIndex = next.findIndex((line) =>
      /^Let me know if you'd like to set up an interview/i.test(line.trim()),
    );
    const insert = ["", `**Location:** ${cleanLocation}`, ""];
    if (closingIndex >= 0) next.splice(closingIndex, 0, ...insert);
    else next.push("", `**Location:** ${cleanLocation}`);
  }

  return next.join("\n").trim();
}

function normalizeBulletOnlyOutput(text: string): string {
  const cleaned = stripTrailingSignOff(text)
    .replace(/\u2014/g, "-")
    .replace(/\u2013/g, "-");
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const bulletish = rawLines.filter((line) => /^[-*\u2022]\s+/.test(line) || /^\d+[.)]\s+/.test(line));
  const source = bulletish.length > 0 ? bulletish : rawLines;
  return source
    .slice(0, 6)
    .map((line) => {
      const withoutMarker = line.replace(/^[-*\u2022]\s+/, "").replace(/^\d+[.)]\s+/, "").trim();
      return withoutMarker ? `- ${withoutMarker}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

async function resumeContentForClaude(
  resume: PublicAccountingSubmittalBulletsInput["resume"],
): Promise<Anthropic.Messages.ContentBlockParam[]> {
  if (!resume) return [];
  const filename = resume.filename || "resume";
  const mimeType = resume.mimeType || "application/octet-stream";
  if (mimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
    return [
      {
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: resume.data.toString("base64"),
        },
        title: filename,
      },
    ];
  }
  if (looksLikeDocx(filename, mimeType)) {
    const docText = await extractDocxText(resume.data);
    return [{ type: "text", text: `--- Resume (${filename}) ---\n${docText.slice(0, 50_000)}` }];
  }
  if (mimeType === LEGACY_DOC_MIME || filename.toLowerCase().endsWith(".doc")) {
    return [{ type: "text", text: `--- Resume (${filename}) ---\n${resume.data.toString("utf-8").slice(0, 50_000)}` }];
  }
  if (/^text\//i.test(mimeType) || /\.(txt|md|rtf)$/i.test(filename)) {
    return [{ type: "text", text: `--- Resume (${filename}) ---\n${resume.data.toString("utf-8").slice(0, 50_000)}` }];
  }
  return [];
}

// ---- Client-facing submittal copy rules (shared by both submittal
// generators) ------------------------------------------------------------

const ET_ZONE = "America/New_York";

const ZIP_RE = /\b\d{5}(?:-\d{4})?\b/g;

// Split a free-form location into city + 2-letter state. formatLocation
// does most of the work (drops trailing "United States", abbreviates
// "Ohio" to "OH"), but it does NOT understand ZIP codes or a missing
// comma, and both of those broke the same-state comparison:
//
//   "Dayton, OH 45410" -> state slot held "OH 45410", which failed the
//   2-letter lookup AND failed to match the role's "OH", so the location
//   was treated as out-of-state and the whole string (ZIP included) went
//   into a client email. That was the 2026-08-07 report.
//
// So: strip ZIPs first, then fall back to peeling a trailing state token
// when there is no comma ("Dayton OH").
function splitCityState(raw: string | null | undefined): { city: string; state: string } {
  const deZipped = (raw ?? "")
    .replace(ZIP_RE, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(?:,\s*)+$/, "")
    .trim();
  const norm = formatLocation(deZipped);
  if (!norm) return { city: "", state: "" };

  const idx = norm.lastIndexOf(",");
  if (idx !== -1) {
    return {
      city: norm.slice(0, idx).trim(),
      state: norm.slice(idx + 1).trim().toUpperCase(),
    };
  }

  // No comma. Peel a trailing state token: "Dayton OH", "Dayton Ohio",
  // "Kansas City Missouri". Two words first so multi-word state names
  // ("New York", "North Carolina") win over a bare last word.
  const words = norm.split(" ").filter(Boolean);
  for (const take of [2, 1]) {
    if (words.length <= take) continue;
    const abbr = normalizeUsState(words.slice(-take).join(" "));
    if (abbr) {
      return { city: words.slice(0, -take).join(" ").trim(), state: abbr };
    }
  }
  return { city: norm.trim(), state: "" };
}

// The candidate's location as the CLIENT should read it: the city, always,
// with no state and no ZIP.
//
// This used to keep the state when it differed from the role's state, on the
// theory that out-of-state is a relocation signal worth surfacing. Andrew's
// call on 2026-08-07: it isn't, and the conditional kept finding new ways to
// leak "TX 77001" into client copy. Submittal write-ups say "Houston". The
// relocation conversation happens on the call, not in the write-up.
//
// Computed here rather than described to the model: the model gets one
// exact string to reuse, so it can't reintroduce the state on a whim.
export function clientFacingCandidateLocation(
  candidateLocation: string | null | undefined,
): string {
  return splitCityState(candidateLocation).city;
}

export function clientFacingCandidateCityState(
  candidateLocation: string | null | undefined,
): string {
  const { city, state } = splitCityState(candidateLocation);
  if (city && state) return `${city}, ${state}`;
  return city;
}

// Timing phrase for the submittal's closing line. Submittals go out every
// day of the week, so a hardcoded "this week" reads wrong from Thursday on
// ("interview him this week" sent Friday afternoon). Resolved against
// Eastern (the desk's timezone) and handed to the model as the exact words
// to use, rather than asking it to reason about today's date.
export function schedulingWindowPhrase(now: Date = new Date()): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: ET_ZONE,
    weekday: "short",
  }).format(now);
  switch (weekday) {
    // Thursday: tomorrow is still live, but most of the ask lands next week.
    case "Thu":
      return "tomorrow or next week";
    // Friday and the weekend: "this week" is already gone.
    case "Fri":
    case "Sat":
    case "Sun":
      return "next week";
    // Mon / Tue / Wed
    default:
      return "this week";
  }
}

// Anti-editorializing rules. The recruiter's complaint: the generator kept
// narrating how well a fact matched the client's own job posting ("$20/hr,
// which lines up with the posted range", "which is exactly what you're
// looking for"). The client wrote the posting; restating it back to them
// reads as padding and costs credibility. State the fact, stop.
const NO_EDITORIALIZING_RULES =
  "- State facts plainly and stop. Never add commentary about how well a fact matches what the client wants.\n" +
  "- Banned phrasing, in any variation: 'which lines up with', 'which matches the posted range', 'exactly what you're looking for', 'right in line with what you need', 'as you requested', 'perfect fit for', 'checks the box on'. If you catch yourself explaining why a fact is good news, delete the explanation and keep the fact.\n" +
  "- Never quote the client's own job posting back to them: not the posted salary range, not the posted requirements, not the years of experience they asked for. They wrote it and they know it.\n";

export async function generatePublicAccountingSubmittalBullets(
  input: PublicAccountingSubmittalBulletsInput,
): Promise<string> {
  const anthropic = getClaude();
  const fullName =
    [input.candidate.firstName, input.candidate.lastName].filter(Boolean).join(" ") ||
    "Candidate";
  const roleLine = input.job?.title
    ? `Target role: ${input.job.title}${input.job.clientName ? ` at ${input.job.clientName}` : ""}`
    : "Target role: public accounting opportunity";
  // Same city-only rule the full submittal uses.
  const clientLocation = clientFacingCandidateLocation(input.candidate.location);
  const candidateBlock =
    `Candidate: ${fullName}\n` +
    `Current title: ${input.candidate.title || "-"}\n` +
    `Current employer: ${input.candidate.employer || "-"}\n` +
    // Raw location withheld on purpose - see the same note in
    // generateSubmittalWriteup's candidateBlock.
    `Location (this is the ONLY location string you may use for the candidate, verbatim): ${clientLocation || "-"}\n` +
    `Expected compensation: ${input.candidate.expectedSalary || "-"}\n` +
    `LinkedIn: ${input.candidate.linkedin || "-"}\n` +
    `Skills: ${(input.candidate.skills || []).slice(0, 25).join(", ") || "-"}\n` +
    `Experience summary:\n${input.candidate.experienceSummary || "-"}\n` +
    `Education:\n${input.candidate.educationSummary || "-"}\n` +
    `Recruiter notes:\n${input.candidate.notes || "-"}`;
  const callContext = input.callContext?.trim();

  const content: Anthropic.Messages.ContentBlockParam[] = [
    {
      type: "text",
      text:
        "Create the AI-generated bullet block for a client-facing public accounting candidate submittal.\n\n" +
        "Output only 4 to 6 dash bullets. No greeting, no header, no closing, no signature, no markdown except dash bullets.\n" +
        "Prioritize these facts when they are stated in the candidate profile or resume:\n" +
        "- CPA license, EA license, CPA eligibility, exam progress, or other public accounting credentials.\n" +
        "- Education.\n" +
        "- Years of public accounting experience.\n" +
        "- Tax return types, audit/accounting areas, industries, software, and client types they have handled.\n" +
        "- Any other commercially useful facts a public accounting client would care about.\n\n" +
        "Rules:\n" +
        "- Never invent a license, degree, year count, return type, software, employer, or achievement.\n" +
        "- If a priority fact is not stated, omit it and use another real relevant fact.\n" +
        "- Use call context only for factual, client-safe details about motivation, compensation, availability, goals, objections, or fit. Do not mention that a fact came from a call transcript.\n" +
        "- Keep each bullet one sentence and client-ready.\n" +
        "- If you mention where the candidate is based, use the Location string from the candidate profile verbatim. NEVER append a state, ZIP code, country, or metro area to it, and never pull a fuller address out of the resume or notes. If the Location string says 'Dayton', the email says 'Dayton'.\n" +
        NO_EDITORIALIZING_RULES +
        "- Use regular hyphens only. Never use em dashes.\n\n" +
        `=== Role context ===\n${roleLine}\n\n` +
        `=== Candidate profile ===\n${candidateBlock}` +
        (callContext ? `\n\n=== Candidate call context ===\n${callContext}` : ""),
    },
    ...(await resumeContentForClaude(input.resume)),
  ];

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1500,
    thinking: { type: "between_tools" },
    system:
      "You write concise client-facing recruiting bullet points for public accounting submittals. " +
      "Be specific, factual, and commercially useful. Never fabricate missing facts. Never use em dashes.",
    messages: [{ role: "user", content }],
  });
  assertClaudeFinished(response, "the submittal bullets");

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
  const bullets = normalizeBulletOnlyOutput(text);
  if (!bullets) throw new Error("Claude returned no public accounting bullets. Try again.");
  return bullets;
}

export async function generateSubmittalWriteup(input: SubmittalInput): Promise<string> {
  const anthropic = getClaude();
  const fullName = [input.candidate.firstName, input.candidate.lastName].filter(Boolean).join(" ") || "Candidate";
  const firstName = input.candidate.firstName || "this candidate";
  const clientFirst = (input.clientContactFirstName ?? "").trim() || "there";
  const greetingLine =
    normalizeSubmittalGreeting(input.clientGreeting) || `Hi ${clientFirst},`;
  const callContext = input.callContext?.trim();
  const candidateContext = input.candidateContext?.trim();
  const recruiterInstructions = input.recruiterInstructions?.trim();
  // Narrative copy gets city only; the final **Location:** field gets city +
  // state when available. Plus a closing timing phrase that respects what day
  // it actually is.
  const clientLocation = clientFacingCandidateLocation(input.candidate.location);
  const clientLocationLine = clientFacingCandidateCityState(input.candidate.location);
  const timingPhrase = schedulingWindowPhrase();

  const customFieldLines = (input.job.customFields ?? [])
    .filter((cf) => cf.name && cf.value)
    .map((cf) => `  - ${cf.name}: ${cf.value}`)
    .join("\n");

  const roleBlock =
    `Target role: ${input.job.title}\n` +
    `Client: ${input.job.clientName || "—"}\n` +
    `Role location(s): ${(input.job.locations ?? []).join(", ") || "—"}\n` +
    `Employment type: ${[input.job.jobType, input.job.employmentType].filter(Boolean).join(" · ") || "—"}\n` +
    `Salary range: ${input.job.salaryRange || "—"}\n` +
    `Department: ${input.job.department || "—"}\n` +
    `Experience range required: ${input.job.experienceRange || "—"}\n` +
    (customFieldLines ? `Other role fields:\n${customFieldLines}\n` : "") +
    (input.job.internalNotes?.trim()
      ? `Internal recruiter notes about this role:\n${input.job.internalNotes.trim().slice(0, 4000)}\n`
      : "") +
    (input.job.description
      ? `\nJob description:\n${input.job.description.trim().slice(0, 8000)}\n`
      : "");

  const candidateBlock =
    `Candidate: ${fullName}\n` +
    `Current title: ${input.candidate.title || "—"}\n` +
    `Current employer: ${input.candidate.employer || "—"}\n` +
    // The RAW candidate location is deliberately NOT in this block. When it
    // was, the model copied it verbatim ("Dayton, OH 45410") no matter what
    // the rules said. Give the model only the two client-safe renderings it
    // needs: city-only for prose and city/state for the final field.
    `Candidate location for prose (city only; never include state or ZIP in body copy): ${clientLocation || "—"}\n` +
    `Candidate location for the final **Location:** line (city and state, no ZIP; use exactly): ${clientLocationLine || clientLocation || "—"}\n` +
    `Expected salary: ${input.candidate.expectedSalary || "—"}\n` +
    `LinkedIn: ${input.candidate.linkedin || "—"}\n` +
    `Skills: ${(input.candidate.skills || []).slice(0, 20).join(", ") || "—"}\n` +
    `Experience summary:\n${input.candidate.experienceSummary || "—"}\n` +
    `Recruiter notes:\n${input.candidate.notes || "—"}`;

  // Andrew, 2026-12-28: when the guidance asks for the candidate's reasons
  // for looking, they get their own bold section after Location instead of
  // a bullet under What He Brings (Zach Brooks submittal).
  const wantsReasonsForLooking =
    /reasons?\s+for\s+(?:looking|leaving|(?:a|the)\s+(?:move|change))|why\s+(?:he|she|they)(?:\s+is|\s+are|'s|'re)?\s+(?:looking|leaving|open)|why\s+(?:he|she|they)\s+wants?\s+to\s+(?:leave|move)/i.test(
      recruiterInstructions ?? "",
    );

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    // Sonnet 5.5 thinks by default and bills the thinking against
    // max_tokens. This call was missed in the 5.5 move, so the model spent
    // the 1400-token budget thinking and the email came back cut off at
    // "**What She Brings:" (Nicole Zhang, 2026-10-21). Thinking off, and
    // headroom for a long writeup.
    max_tokens: 2500,
    thinking: { type: "between_tools" },
    system:
      "You write candidate submittal emails for BreakPoint Talent recruiters. " +
      "The output goes straight into the recruiter's submittal email body, they do not reformat it. " +
      "Section headers MUST be wrapped in **double-asterisks** (Markdown bold). The email renderer turns those into real bold tags in Gmail. " +
      "Bullets MUST use a leading dash followed by a space ('- '). " +
      "Do NOT use any other markdown (no #, no *, no _ italics, no numbered lists). " +
      "NEVER use em dashes anywhere in the output. Use a colon, comma, parentheses, or a period plus new sentence instead. Hyphens (`-`) are fine for compound words and bullet markers. " +
      "Confident, concise, recruiter voice. Never fabricate facts not in the source data. " +
      "Always tie the candidate's background to the specific role: this is a targeted pitch, not a generic summary. " +
      "Tie it by CHOOSING which facts to show, never by narrating the match. The client wrote the job posting, so never tell them a fact lines up with what they asked for. " +
      "The email is sent by the recruiter under their own name, so it is ALWAYS written in the first person from the recruiter's perspective: 'I', 'me', 'my'. " +
      "NEVER refer to the recruiter in the third person or by name: no first name, no 'the recruiter', no 'our recruiter', no 'BreakPoint's recruiter'. When the guidance says 'I' or 'my' (for example 'say I like his personality'), that is the sender speaking, so write 'I really liked his personality', never '<Name> liked his personality' or 'the recruiter liked his personality'. " +
      "The sender may add generation guidance, written in their own voice. That guidance is a direct instruction, not a suggestion: it decides length, tone, which facts lead, which sources to draw from, and what to leave out. " +
      "The only things it cannot change are the section markers, the greeting and closing lines, the Comp Target and Location rules, client-safe judgment, and the ban on invented facts.",
    messages: [
      {
        role: "user",
        content:
          (recruiterInstructions
            ? "=== The sender's generation guidance (read this first; apply every instruction in it; it outranks the defaults below) ===\n" +
              recruiterInstructions.slice(0, 3000) +
              "\n=== end of the sender's guidance ===\n\n"
            : "") +
          `You are writing a candidate submittal for ${fullName} for the ${input.job.title} role at ${input.job.clientName || "the client"}. ` +
          "Write a targeted submittal email that makes the case for why THIS candidate fits THIS role, not a generic candidate summary. " +
          "Use the role context (title, location, employment type, salary range, experience range, description if present, custom fields) to frame the candidate. " +
          "In 'What [She/He] Brings' and 'Technically', explicitly reference experience and skills from the candidate that align with what the role needs. " +
          "Use additional candidate context when it adds concrete, client-safe facts about motivation, compensation, availability, goals, objections, communication style, or fit. Do not mention Game Plan, call transcripts, call summaries, texts, AI notes, or internal recruiter notes in the email. " +
          "If there's a real mismatch (e.g. candidate's stack doesn't match), stay honest, don't manufacture fit.\n\n" +
          "Output MUST match this EXACT structure, with the `**…**` bold wrappers and the dash bullets preserved verbatim:\n\n" +
          `${greetingLine}\n\n` +
          `Here is a candidate I wanted to show you for the ${input.job.title} role.\n\n` +
          `**About ${firstName}:**\n` +
          "<2 to 3 sentences by default: who they are, where they're based, most relevant experience, closest parallel to what the job requires>\n\n" +
          "**What [She/He] Brings:**\n" +
          "- <Bullet 1: strongest relevant point, naturally labeled>\n" +
          "- <Bullet 2>\n" +
          "- <Bullet 3>\n" +
          "- <Bullet 4; 3 to 4 bullets by default, fewer when the guidance asks for short>\n\n" +
          "**Technically:**\n" +
          "- <Honest assessment of their technical toolkit: concrete tools / stacks / certifications that match the role>\n\n" +
          "**Comp Target:** <the number or range on its own; if unknown, say 'Open / to be discussed'. Never compare it to the client's posted range.>\n\n" +
          "**Location:** <the candidate location for the final **Location:** line, verbatim; include city and state when available; no ZIP>\n\n" +
          (wantsReasonsForLooking
            ? "**Reasons for Looking:** <1 to 3 sentences, on the same line as the label: why the candidate is open to a move, in client-safe wording. Start with the reason itself, never with 'Why he is looking:' or any other repeat of the label.>\n\n"
            : "") +
          `Let me know if you'd like to set up an interview with [her/him] ${timingPhrase}.\n\n` +
          "Rules:\n" +
          "- Replace [She/He] and [her/him] with the correct pronouns; infer from the candidate's name if possible, otherwise use 'them/they'.\n" +
          `- The opening greeting MUST be exactly: ${greetingLine}\n` +
          `- The closing line's timing phrase is '${timingPhrase}'. Use it exactly. Do not substitute 'this week' or any other timing wording.\n` +
          `- In the About paragraph and all other narrative/body copy, mention the candidate location as city only: ${clientLocation || "—"}. Do not add a state, ZIP code, country, or metro area there.\n` +
          `- In the **Location:** line, use exactly this value: ${clientLocationLine || clientLocation || "—"}. This is the only place the candidate state belongs, and it must never include a ZIP code.\n` +
          NO_EDITORIALIZING_RULES +
          "- Keep the `**…**` bold wrappers on the section headers, the `**Comp Target:**` and `**Location:**` labels, and the `**About [Name]:**` header. Do not bold body copy.\n" +
          "- Dash bullets ('- ') only; never '•', '*', or numbered lists.\n" +
          "- Do NOT include a signature or 'Dear'; the recruiter's email signature handles closings.\n" +
          "- Do NOT paraphrase the whole job description; pull the parts that matter and tie them to the candidate.\n" +
          "- First person only. The sender is the recruiter, so any opinion or impression of the candidate is 'I' ('I liked his personality', 'I was impressed by'). The sender's name and the phrase 'the recruiter' must not appear anywhere in the email. 'I' and 'my' in the guidance mean the sender.\n" +
          "- The sender's generation guidance, when present at the top of this message, outranks every default in this template except the section markers, the greeting and closing lines, the Comp Target and Location rules, and the no-fabrication rule. Apply each instruction in it literally:\n" +
          "  - Length words ('short', 'brief', 'tight', 'quick', 'concise', 'keep it to two bullets'): About becomes 1 to 2 sentences, What [She/He] Brings becomes 2 bullets of one sentence each, Technically becomes one short line. Cut adjectives and context before cutting facts.\n" +
          "  - Source words ('from the call', 'what she told me', 'the conversation', 'our screen', 'the transcript'): lead with facts from the Candidate call context section. Use the candidate's own specifics from that call (numbers, reasons, timelines, motivations, what they are looking for) in client-safe wording, and let resume facts fill in only what the call did not cover. Never say the facts came from a call.\n" +
          "  - Emphasis words ('focus on', 'highlight', 'make sure to mention', 'lead with', 'play up'): that topic is bullet 1 and also appears in the About paragraph.\n" +
          "  - Exclusion words ('leave out', 'don't mention', 'skip', 'downplay'): that fact appears nowhere in the email, or is reduced to a passing mention when asked to downplay.\n" +
          "  - Reasons for looking ('reasons for looking', 'why he is looking', 'why she wants to leave', 'motivation for a move'): the reasons get their OWN bold section, `**Reasons for Looking:**`, placed directly after the `**Location:**` line and before the closing line, with the text on the same line as the label. Never put the reasons in a What [She/He] Brings bullet or in the About paragraph, and do not repeat the label inside the text. Leave this section out entirely when the guidance does not ask for it.\n" +
          "  - Tone words ('casual', 'warmer', 'more formal', 'punchy', 'conversational'): change the voice of the body copy to match.\n" +
          "  - Any other instruction: do what it says. If one piece of guidance would require inventing a fact or breaking a client-safe rule, skip only that piece and follow the rest.\n" +
          "  - Before you finish, re-read the guidance and check the email against each instruction in it.\n" +
          "- Never invent facts not in the source data. If a field is missing, omit that line honestly.\n\n" +
          "=== Role context ===\n" +
          roleBlock +
          "\n=== Candidate profile ===\n" +
          candidateBlock +
          (candidateContext
            ? `\n\n=== Additional candidate context for submittal generation ===\n${candidateContext}`
            : "") +
          (callContext ? `\n\n=== Candidate call context ===\n${callContext}` : ""),
      },
    ],
  });

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("Claude returned no submittal writeup. Try again.");
  // Never hand back half an email. A truncated reply used to land in the
  // composer as-is, with an unclosed "**" header and the sections missing.
  assertClaudeFinished(response, "the submittal");
  // Preserve `**…**` / `__…__` markers — they're load-bearing for the HTML
  // conversion on send. stripMarkdownToPlain would flatten them. Strip any
  // stray closing sign-off so the recruiter's real signature isn't doubled
  // when withSignature appends it at send time.
  // A reply with the line breaks missing renders as one paragraph in the
  // composer. Restore the structure, and say so in the server log so a
  // repeat is visible in Vercel without a screenshot.
  const rawNewlines = (text.match(/\n/g) ?? []).length;
  if (rawNewlines < 6) {
    console.warn("[submittal-flat-reply] Claude returned the submittal with almost no line breaks; structure restored server-side.", {
      newlines: rawNewlines,
      chars: text.length,
      blocks: response.content.length,
      model: response.model,
      head: text.slice(0, 200),
    });
  }
  return forceSubmittalLocationPresentation(
    forceOpeningGreeting(stripTrailingSignOff(normalizeSubmittalStructure(text)), greetingLine),
    clientLocation,
    clientLocationLine,
  );
}

// Generates the anonymous candidate-facing client blurb — the
// {{client_blurb}} merge field. Returns a short lowercase-start noun
// phrase that describes the client WITHOUT naming it, so it slots into
// "My client, ____, is looking to add a [title]." e.g. "a growing CPA
// firm in Northeast Ohio". Plain string, no quotes, no period, no em
// dashes. `extraSystem` carries the Personal Trainer rules appendix the
// caller builds per-org (same pattern as the other Claude callers).
export type ClientBlurbInput = {
  name: string;
  overview?: string | null;
  industry?: string | null;
  // Titles of the client's currently-open roles, for light context.
  jobTitles?: string[];
  // Per-org Personal Trainer rules, appended to the system prompt.
  extraSystem?: string;
};

// Tidy whatever Claude returns into a single clean phrase: drop wrapping
// quotes, strip banned em/en dashes, remove a trailing period, collapse
// whitespace, lowercase the first letter, and hard-cap the length so a
// stray sentence can never blow out the outreach line.
export function normalizeClientBlurb(raw: string): string {
  let s = (raw ?? "").trim();
  // Keep only the first line if the model added stray commentary.
  s = s.split(/\r?\n/)[0].trim();
  // Strip a single layer of wrapping straight or smart quotes.
  s = s.replace(/^['"‘’“”]+/, "").replace(/['"‘’“”]+$/, "").trim();
  s = stripBannedDashes(s);
  s = s.replace(/\s+/g, " ").trim();
  // Drop trailing sentence punctuation — the blurb sits inside a sentence.
  s = s.replace(/[.!?;,]+$/, "").trim();
  // Lowercase the first character so "My client, a growing..." reads right,
  // unless it starts with an acronym (two+ consecutive capitals, e.g. "PE-").
  if (s.length > 0 && !/^[A-Z]{2}/.test(s)) {
    s = s.charAt(0).toLowerCase() + s.slice(1);
  }
  // ~10 words / 90 chars is the design ceiling; trim extra words cleanly.
  const words = s.split(" ");
  if (words.length > 12) s = words.slice(0, 12).join(" ");
  if (s.length > 90) s = s.slice(0, 90).replace(/[\s,]+\S*$/, "").trim();
  return s;
}

export async function generateClientBlurb(input: ClientBlurbInput): Promise<string> {
  const anthropic = getClaude();
  const name = (input.name ?? "").trim() || "the client";
  const overview = (input.overview ?? "").trim();
  const industry = (input.industry ?? "").trim();
  const jobTitles = (input.jobTitles ?? []).filter(Boolean).slice(0, 5);

  const contextLines = [
    `Client name (DO NOT use this name in your answer): ${name}`,
    industry ? `Industry: ${industry}` : "",
    jobTitles.length ? `Currently hiring for: ${jobTitles.join(", ")}` : "",
    overview ? `About the client:\n${overview.slice(0, 4000)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const system =
    "You write a single anonymous descriptor of a hiring client for a recruiter's candidate outreach email. " +
    "The descriptor must NEVER name or obviously identify the client. " +
    "Output ONLY the descriptor itself — no preamble, no quotes, no markdown, no trailing punctuation." +
    (input.extraSystem ?? "");

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 100,
    thinking: { type: "between_tools" },
    system,
    messages: [
      {
        role: "user",
        content:
          "Write a short, anonymous noun phrase describing this client so it can complete the sentence:\n" +
          '  "My client, ____, is looking to add a [job title]."\n\n' +
          "Rules:\n" +
          "- Start lowercase (e.g. 'a growing CPA firm in Northeast Ohio', 'a PE-backed multi-office accounting firm').\n" +
          "- Maximum 10 words.\n" +
          "- Describe industry, size, stage, region, or structure — whatever is most distinctive and true.\n" +
          "- NEVER name the client or use any wording that identifies them specifically.\n" +
          "- No quotes, no period at the end, no em dashes. Just the phrase.\n" +
          "- Never invent facts; if little is known, keep it generic but accurate (e.g. 'a growing accounting firm').\n\n" +
          "=== Client context ===\n" +
          contextLines,
      },
    ],
  });
  assertClaudeFinished(response, "the client blurb");

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  const blurb = normalizeClientBlurb(text);
  if (!blurb) throw new Error("Claude returned an empty client blurb. Try again.");
  return blurb;
}

// Summarizes benefits material — PDFs and/or pasted text — into a clean,
// scannable brief for a recruiter sharing benefits with a candidate.
export async function summarizeBenefits(params: {
  pastedText?: string;
  attachments?: BenefitsAttachment[];
}): Promise<string> {
  const anthropic = getClaude();
  const parts = params.attachments ?? [];
  const pasted = (params.pastedText ?? "").trim();

  if (parts.length === 0 && !pasted) {
    throw new Error("Nothing to summarize - upload a file or paste some text.");
  }

  const content: Anthropic.Messages.ContentBlockParam[] = [];

  for (const file of parts) {
    if (file.mimeType === "application/pdf") {
      content.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: file.data.toString("base64"),
        },
        title: file.filename,
      });
    } else if (looksLikeDocx(file.filename, file.mimeType)) {
      const docText = await extractDocxText(file.data);
      content.push({
        type: "text",
        text: `--- File: ${file.filename} ---\n${docText.slice(0, 50_000)}`,
      });
    } else {
      // Text-ish fallback: .txt/.md/etc. Skips binary legacy .doc which is unsupported.
      const maybeText = file.data.toString("utf-8");
      content.push({
        type: "text",
        text: `--- File: ${file.filename} ---\n${maybeText.slice(0, 50_000)}`,
      });
    }
  }

  if (pasted) {
    content.push({
      type: "text",
      text: `--- Pasted notes ---\n${pasted}`,
    });
  }

  content.push({
    type: "text",
    text:
      "Extract the key benefits facts for a candidate. " +
      "Output ONLY a GitHub-flavored markdown bulleted list - no intro, no summary paragraph, no trailing commentary, no code fences. " +
      "Each line is a markdown list item in the form `- **Label:** value` - a hyphen + space bullet, the label bolded with double asterisks, then the value in plain text. One category per line. " +
      "Keep values short and factual - numbers, carriers, waiting-period days, match percentages. " +
      "Do not invent details. If a category isn't in the source, skip the bullet.\n\n" +
      "Produce bullets for whichever of these are present:\n" +
      "- **Medical:** (carrier, employee cost, plan tiers)\n" +
      "- **Dental:** (carrier, employee cost)\n" +
      "- **Vision:** (carrier, employee cost)\n" +
      "- **HSA/FSA:** (employer contribution, if any)\n" +
      "- **401(k):** (match %, vesting, eligibility)\n" +
      "- **PTO:** (days/year, accrual rate)\n" +
      "- **Holidays:** (number/year)\n" +
      "- **Parental Leave:** (weeks paid)\n" +
      "- **Bonus / Commission / Equity:** (structure)\n" +
      "- **Remote / Hybrid:** (policy)\n" +
      "- **Stipends / Perks:** (commuter, home office, wellness, etc.)\n" +
      "- **Eligibility / Waiting Period:** (days to enroll)\n" +
      "- **{Other}:** add a bullet per notable item not covered above. Omit if nothing else is notable.\n\n" +
      "No other content. Just the markdown bullets, one per line. If the source is empty or unreadable, output exactly one line: " +
      "'- **Source:** No readable benefits info.'",
  });

  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    thinking: { type: "adaptive" },
    output_config: { effort: "low" },
    system:
      "You extract benefits facts from carrier packets, HR PDFs, and recruiter notes. " +
      "Be factual - only summarize what's present. Never speculate about coverage levels that aren't stated.",
    messages: [{ role: "user", content }],
  });

  const text = response.content
    .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("Claude returned no summary text. Try again or adjust the inputs.");
  assertClaudeFinished(response, "the benefits summary");
  // Keep the markdown bullets intact (MarkdownProse renders `- **Label:** value`
  // as a clean bold-labeled bullet list); only strip the banned em/en dashes.
  // stripMarkdownToPlain here was the regression that flattened the bullets.
  return stripBannedDashes(text);
}
