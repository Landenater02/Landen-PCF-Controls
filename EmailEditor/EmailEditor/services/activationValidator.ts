import type {
  CommunicationAuthoringState,
  DynamicContentDefinition,
  RecipientConfiguration,
} from "../types";

export interface ActivationValidationResult {
  issues: string[];
  missingTokenKeys: string[];
  invalidRecipientFields: string[];
  legacyRecipientCount: number;
}

const RECIPIENT_FIELDS: readonly {
  key: "to" | "cc" | "bcc";
  label: "Send to" | "Cc" | "Bcc";
  required: boolean;
}[] = [
  { key: "to", label: "Send to", required: true },
  { key: "cc", label: "Cc", required: false },
  { key: "bcc", label: "Bcc", required: false },
];

const TOKEN_PATTERN = /\{\{\s*(dts_[a-z0-9_]+)\s*\}\}/gi;
const ANY_MARKER_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

function collectStrings(value: unknown, target: string[], depth = 0): void {
  if (depth > 100 || value === null || value === undefined) return;
  if (typeof value === "string") {
    target.push(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectStrings(item, target, depth + 1));
    return;
  }
  if (typeof value !== "object") return;
  Object.values(value as Record<string, unknown>).forEach((item) => collectStrings(item, target, depth + 1));
}

function collectDynamicTokenNodes(
  value: unknown,
  keys: Set<string>,
  invalidKeys: Set<string>,
  depth = 0,
): void {
  if (depth > 100 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    value.forEach((item) => collectDynamicTokenNodes(item, keys, invalidKeys, depth + 1));
    return;
  }
  if (typeof value !== "object") return;

  const record = value as Record<string, unknown>;
  if (record.type === "dynamicToken") {
    const attrs = record.attrs && typeof record.attrs === "object"
      ? record.attrs as Record<string, unknown>
      : {};
    const key = typeof attrs.key === "string" ? attrs.key.trim() : "";
    if (/^dts_[a-z0-9_]+$/i.test(key)) keys.add(key.toLowerCase());
    else invalidKeys.add(key || "missing dynamic token key");
  }
  Object.values(record).forEach((item) => collectDynamicTokenNodes(item, keys, invalidKeys, depth + 1));
}

function tokenKeysIn(value: unknown): string[] {
  const strings: string[] = [];
  const keys = new Set<string>();
  const invalidKeys = new Set<string>();
  collectStrings(value, strings);
  collectDynamicTokenNodes(value, keys, invalidKeys);
  strings.forEach((text) => {
    TOKEN_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TOKEN_PATTERN.exec(text)) !== null) keys.add(match[1].toLowerCase());
  });
  return Array.from(keys);
}

function unsupportedMarkersIn(value: unknown): string[] {
  const strings: string[] = [];
  const markers = new Set<string>();
  const dynamicTokenKeys = new Set<string>();
  collectStrings(value, strings);
  collectDynamicTokenNodes(value, dynamicTokenKeys, markers);
  strings.forEach((text) => {
    ANY_MARKER_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ANY_MARKER_PATTERN.exec(text)) !== null) {
      const marker = match[1].trim();
      if (!/^dts_[a-z0-9_]+$/i.test(marker)) markers.add(marker);
    }
  });
  return Array.from(markers);
}

export function invalidLiteralRecipients(template: string): string[] {
  const trimmed = template.trim();
  if (!trimmed) return [];
  TOKEN_PATTERN.lastIndex = 0;
  const withTokenPlaceholders = trimmed.replace(TOKEN_PATTERN, "dynamic@example.invalid");
  return withTokenPlaceholders
    .split(/[;,\r\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => !EMAIL_PATTERN.test(item));
}

function legacyRecipientCount(configuration: RecipientConfiguration): number {
  return Array.isArray(configuration.recipients) ? configuration.recipients.length : 0;
}

export function validateCommunicationForActivation(
  state: CommunicationAuthoringState,
  design: unknown,
): ActivationValidationResult {
  const issues: string[] = [];
  const invalidRecipientFields: string[] = [];

  if (!state.trigger.root || (state.trigger.message !== "Create" && state.trigger.message !== "Update")) {
    issues.push("Choose the record type and event that start this email.");
  }
  if (!state.subject.trim()) issues.push("Add a subject.");
  if (/[\r\n]/.test(state.subject)) issues.push("Remove line breaks from the subject.");

  RECIPIENT_FIELDS.forEach(({ key, label, required }) => {
    const template = state[key].template || "";
    const mappedRecipients = Array.isArray(state[key].recipients) ? state[key].recipients : [];
    if (required && !template.trim() && mappedRecipients.length === 0) {
      issues.push("Add at least one Send to address or personalized value.");
      invalidRecipientFields.push(label);
      return;
    }
    const invalid = invalidLiteralRecipients(template);
    if (invalid.length > 0) {
      issues.push(`${label} contains an invalid fixed email address: ${invalid[0]}`);
      invalidRecipientFields.push(label);
    }
  });

  const legacyByField = RECIPIENT_FIELDS.map(({ key, label }) => ({
    label,
    count: legacyRecipientCount(state[key]),
  })).filter((item) => item.count > 0);
  const legacyCount = legacyByField.reduce((total, item) => total + item.count, 0);
  if (legacyCount > 0) {
    const summary = legacyByField.map((item) => `${item.label} (${item.count})`).join(", ");
    issues.push(`Clear the legacy record-recipient mappings before activation: ${summary}.`);
  }

  const authoredSurfaces = {
    subject: state.subject,
    preheaderText: state.preheaderText,
    to: state.to.template || "",
    cc: state.cc.template || "",
    bcc: state.bcc.template || "",
    design,
  };
  const definitionsByKey = new Map<string, DynamicContentDefinition>(
    state.dynamicContent.map((definition) => [definition.key.toLowerCase(), definition]),
  );
  const missingTokenKeys = tokenKeysIn(authoredSurfaces)
    .filter((key) => !definitionsByKey.has(key))
    .sort();
  if (missingTokenKeys.length > 0) {
    issues.push(`Replace or restore missing personalized values: ${missingTokenKeys.map((key) => `{{${key}}}`).join(", ")}.`);
  }

  const unsupportedMarkers = unsupportedMarkersIn(authoredSurfaces);
  if (unsupportedMarkers.length > 0) {
    issues.push(`Replace unsupported dynamic markers: ${unsupportedMarkers.map((marker) => `{{${marker}}}`).join(", ")}.`);
  }

  return {
    issues,
    missingTokenKeys,
    invalidRecipientFields,
    legacyRecipientCount: legacyCount,
  };
}
