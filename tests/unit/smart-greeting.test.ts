import assert from "node:assert/strict";
import { applyMergeFields, buildSmartGreeting } from "../../src/lib/merge-fields";

assert.equal(
  buildSmartGreeting([{ name: "Jane Smith", email: "jane@example.com" }]),
  "Hi Jane,",
);

assert.equal(
  buildSmartGreeting([
    { name: "Jane Smith", email: "jane@example.com" },
    { name: "Tom Brown", email: "tom@example.com" },
  ]),
  "Hi Jane and Tom,",
);

assert.equal(
  buildSmartGreeting([
    { name: "Jane Smith", email: "jane@example.com" },
    { name: "Tom Brown", email: "tom@example.com" },
    { name: "Priya Rao", email: "priya@example.com" },
  ]),
  "Hi Team,",
);

assert.equal(
  buildSmartGreeting([
    { name: "Jane Smith", email: "jane@example.com" },
    { name: "Jane Smith", email: "jane@example.com" },
  ]),
  "Hi Jane,",
);

assert.equal(buildSmartGreeting([]), "Hi there,");

console.log("smart-greeting tests passed");

// The client confirmation template opens with the single-contact token.
// With a smart greeting supplied, that salutation greets everyone picked;
// without one, it still greets the primary contact.
const two = { clientContactFirstName: "Jane", greeting: "Hi Jane and Tom," };

assert.equal(
  applyMergeFields("Hi [Client Contact First Name],\n\nConfirming the interview.", two),
  "Hi Jane and Tom,\n\nConfirming the interview.",
);
assert.equal(
  applyMergeFields("<p>Hi [Client Contact First Name],<br><br>Confirming the interview.</p>", two, { html: true }),
  "<p>Hi Jane and Tom,<br><br>Confirming the interview.</p>",
);
assert.equal(
  applyMergeFields("Dear {{client_contact_first_name}},\nConfirming.", { ...two, greeting: "Hi Team," }),
  "Dear Team,\nConfirming.",
);
// The token outside a salutation keeps its one-person value.
assert.equal(
  applyMergeFields("Hi [Client Contact First Name],\n\nPlease forward to [Client Contact First Name] if needed.", two),
  "Hi Jane and Tom,\n\nPlease forward to Jane if needed.",
);
// No smart greeting supplied: unchanged behavior.
assert.equal(
  applyMergeFields("Hi [Client Contact First Name],\n\nConfirming.", { clientContactFirstName: "Jane" }),
  "Hi Jane,\n\nConfirming.",
);
assert.equal(applyMergeFields("[Greeting]\n\nConfirming.", two), "Hi Jane and Tom,\n\nConfirming.");

console.log("smart-greeting salutation tests passed");
