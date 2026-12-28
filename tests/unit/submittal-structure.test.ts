import assert from "node:assert/strict";
import { normalizeSubmittalStructure } from "../../src/lib/claude";
import { markdownishTextToEmailHtml } from "../../src/lib/ai-output-formatting";

// The Troy Smith reply of 2026-12-07, as it reached the composer: one run
// of text, greeting glued to the opening sentence, headers and dash
// bullets inline.
const flat =
  "Hi there, Here is a candidate I wanted to show you for the Business Development Manager role. " +
  "**About Troy:** Troy is a B2B route and territory sales professional based in Union with over 10 years of experience selling recurring service programs to businesses. He currently manages a route at Economy Linen & Towel Service, where he grew revenue 35% and kept 98% of his accounts. " +
  "**What He Brings:** - Route-based B2B selling: He has spent his career growing recurring service accounts, including a 35% revenue increase on his current route and a 25% increase at AmeriPride Services. " +
  "- New business development: At Red Bull Distribution Company he won 20+ new accounts through prospecting and consultative selling, finishing in the top 10% regionally. " +
  "- Retention and upselling: He holds a 98% account retention rate and consistently expands service with existing clients through consultative recommendations. " +
  "- Drive and presence: Troy is motivated to build something new. He is a strong communicator, easy to talk to, and comes across as hungry to take on a fresh territory and build it from the ground up. " +
  "**Technically:** - CRM and pipeline: Daily Salesforce user for tracking opportunities and pipeline visibility. " +
  "**Comp Target:** $60,000 base **Location:** Union, KY Let me know if you'd like to set up an interview with him next week.";

const fixed = normalizeSubmittalStructure(flat);

assert.ok(fixed.startsWith("Hi there,\n\nHere is a candidate I wanted to show you for the Business Development Manager role.\n\n**About Troy:**\nTroy is a B2B"), "greeting, opener and About header each on their own line");
assert.ok(fixed.includes("accounts.\n\n**What He Brings:**\n- Route-based B2B selling: He has spent"), "What He Brings opens a list");
assert.ok(fixed.includes("AmeriPride Services.\n- New business development:"), "second bullet on its own line");
assert.ok(fixed.includes("regionally.\n- Retention and upselling:"), "third bullet on its own line");
assert.ok(fixed.includes("recommendations.\n- Drive and presence:"), "fourth bullet on its own line");
assert.ok(fixed.includes("ground up.\n\n**Technically:**\n- CRM and pipeline:"), "Technically opens a list");
assert.ok(fixed.includes("visibility.\n\n**Comp Target:** $60,000 base\n\n**Location:** Union, KY\n\nLet me know if you'd like to set up an interview with him next week."), "Comp Target and Location stay inline, closing line stands alone");
assert.equal(fixed.split("\n- ").length - 1, 5, "five dash bullets, each at a line start");
assert.ok(!/[^\n]\s-\s\S/.test(fixed.replace(/\n- /g, "\n")), "no dash bullet left inline");

// Through the composer's HTML conversion the lists are real lists.
const html = markdownishTextToEmailHtml(fixed);
assert.equal((html.match(/<ul>/g) ?? []).length, 2, "two bullet lists");
assert.equal((html.match(/<li>/g) ?? []).length, 5, "five list items");
assert.ok(!html.includes(" - "), "no literal dash markers in the HTML");
assert.ok(html.startsWith("<p>Hi there,</p><p>Here is a candidate"), "greeting is its own paragraph, once");

// A well-formed reply passes through untouched.
const wellFormed = [
  "Hi Jane,",
  "",
  "Here is a candidate I wanted to show you for the Tax Manager role.",
  "",
  "**About Nicole:**",
  "Nicole is a CPA based in Dayton with eight years in public accounting.",
  "",
  "**What She Brings:**",
  "- Review experience: Signs off on 1040 and 1120-S returns for a 400-client book.",
  "- Client management: Runs planning meetings with owners (no partner in the room).",
  "",
  "**Technically:**",
  "- CCH Axcess, QuickBooks Online, and Excel modeling.",
  "",
  "**Comp Target:** $110,000 to $120,000",
  "",
  "**Location:** Dayton, OH",
  "",
  "Let me know if you'd like to set up an interview with her this week.",
].join("\n");
assert.equal(normalizeSubmittalStructure(wellFormed), wellFormed, "well-formed text is unchanged");

// A bold label inside a bullet is the bullet's text, not a header.
const labeledBullet = "**What He Brings:**\n- **About the territory:** He covers three counties.\n- **Location:** flexible on travel.";
assert.equal(normalizeSubmittalStructure(labeledBullet), labeledBullet, "bold labels inside bullets stay put");

// Only a blank line is missing between paragraphs: still repaired, nothing else touched.
assert.equal(
  normalizeSubmittalStructure("Hi there,\n\nHere is a candidate. **About Sam:** Sam is a controller."),
  "Hi there,\n\nHere is a candidate.\n\n**About Sam:**\nSam is a controller.",
);

// The optional Reasons for Looking section (asked for in the guidance)
// gets its own paragraph after Location, text inline with the label.
assert.equal(
  normalizeSubmittalStructure(
    "**Location:** Beavercreek, OH **Reasons for Looking:** He wants stronger training. Let me know if you'd like to set up an interview with him this week.",
  ),
  "**Location:** Beavercreek, OH\n\n**Reasons for Looking:** He wants stronger training.\n\nLet me know if you'd like to set up an interview with him this week.",
);

console.log("submittal-structure tests passed");
