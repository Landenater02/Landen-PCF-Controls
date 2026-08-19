import {
  invalidLiteralRecipients,
  validateCommunicationForActivation,
} from "../EmailEditor/emailActivationValidation";
import type { CommunicationAuthoringState } from "../EmailEditor/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function state(overrides: Partial<CommunicationAuthoringState> = {}): CommunicationAuthoringState {
  return {
    subject: "Welcome {{dts_account_name_text}}",
    preheaderText: "",
    sendMode: 100000000,
    importance: 100000001,
    allowParentOverride: true,
    dynamicContent: [{
      id: "account-name",
      key: "dts_account_name_text",
      displayName: "Account name",
      sourcePath: "Account > Account Name",
      defaultValue: "",
      kind: "text",
    }],
    trigger: {
      schemaVersion: 1,
      enabled: false,
      message: "Create",
      updateAttributes: [],
      root: { logicalName: "account", entitySetName: "accounts", displayName: "Account" },
    },
    regarding: { schemaVersion: 1 },
    sender: { schemaVersion: 1 },
    to: { schemaVersion: 1, recipients: [], template: "recipient@example.com" },
    cc: { schemaVersion: 1, recipients: [], template: "" },
    bcc: { schemaVersion: 1, recipients: [], template: "" },
    ...overrides,
  };
}

assert(invalidLiteralRecipients("person@example.com; {{dts_contact_email_text}}").length === 0,
  "fixed addresses and personalized recipients should be accepted");
assert(invalidLiteralRecipients("not-an-email").length === 1,
  "invalid fixed recipient text should be rejected");

const valid = validateCommunicationForActivation(state(), {
  type: "doc",
  content: [{ type: "dynamicToken", attrs: { key: "dts_account_name_text" } }],
});
assert(valid.issues.length === 0, `expected a valid communication, got: ${valid.issues.join(" | ")}`);

const missing = validateCommunicationForActivation(state({ dynamicContent: [] }), {
  html: "Hello {{dts_account_name_text}}",
});
assert(missing.missingTokenKeys.includes("dts_account_name_text"),
  "missing personalized definitions should block activation");

const missingBodyNode = validateCommunicationForActivation(state({
  subject: "Welcome",
  dynamicContent: [],
}), {
  type: "doc",
  content: [{ type: "dynamicToken", attrs: { key: "dts_orphaned_body_value" } }],
});
assert(missingBodyNode.missingTokenKeys.includes("dts_orphaned_body_value"),
  "missing personalized definitions used only by an atomic body node should block activation");

const malformedBodyNode = validateCommunicationForActivation(state({ subject: "Welcome" }), {
  type: "doc",
  content: [{ type: "dynamicToken", attrs: { key: "account_name" } }],
});
assert(malformedBodyNode.issues.some((issue) => issue.includes("unsupported dynamic markers")),
  "malformed atomic body nodes should block activation");

const legacy = validateCommunicationForActivation(state({
  bcc: {
    schemaVersion: 1,
    template: "",
    recipients: [{
      id: "legacy-contact",
      displayName: "Legacy contact",
      path: {
        root: { logicalName: "account", entitySetName: "accounts", displayName: "Account" },
        segments: [],
        terminal: { logicalName: "contact", entitySetName: "contacts", displayName: "Contact" },
        displayPath: "Account > Contact",
      },
    }],
  },
}), {});
assert(legacy.legacyRecipientCount === 1, "hidden legacy Bcc mappings should block activation");

const malformed = validateCommunicationForActivation(state({ subject: "Hello {{account_name}}" }), {});
assert(malformed.issues.some((issue) => issue.includes("unsupported dynamic markers")),
  "unsupported markers should block activation");

const dynamicRecipient = validateCommunicationForActivation(state({
  to: { schemaVersion: 1, recipients: [], template: "{{dts_account_name_text}}" },
}), {});
assert(dynamicRecipient.issues.length === 0,
  "a valid personalized recipient should be supported by the reusable control");

console.log("email activation validation tests passed");
