import {
  DynamicContentDefinition,
  DynamicImageSourceFormat,
  EmailEditorState,
  ParsedEmailDocument,
  StoredEmailDesign,
} from "../../types";
import { isValidTokenKey, normalizeTokenKey, tokenFor } from "../tokens/tokenContracts";

export const STATE_MARKER = "LANDEN_EMAIL_EDITOR_STATE_V1";
const STATE_PATTERN = new RegExp(`\\s*<!--\\s*${STATE_MARKER}:([A-Za-z0-9+/=]+)\\s*-->\\s*$`);

function encodeBase64Utf8(value: string): string {
  const encoded = encodeURIComponent(value).replace(
    /%([0-9A-F]{2})/g,
    (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return btoa(encoded);
}

function decodeBase64Utf8(value: string): string {
  const binary = atob(value);
  let encoded = "";
  for (let index = 0; index < binary.length; index += 1) {
    encoded += `%${binary.charCodeAt(index).toString(16).padStart(2, "0")}`;
  }
  return decodeURIComponent(encoded);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeDefinition(value: unknown, index: number): DynamicContentDefinition | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const candidate = value as Record<string, unknown>;
  const displayName = readString(candidate.displayName) || readString(candidate.name);
  const key = normalizeTokenKey(readString(candidate.key) || readString(candidate.token));

  if (!displayName || !isValidTokenKey(key)) {
    return undefined;
  }

  const structuredPath = typeof candidate.path === "object" && candidate.path !== null
    ? candidate.path as DynamicContentDefinition["path"]
    : undefined;

  const kindRaw = readString(candidate.kind);
  const kind = kindRaw === "image" || kindRaw === "condition" || kindRaw === "relatedItems"
    ? kindRaw as NonNullable<DynamicContentDefinition["kind"]>
    : "text";

  const imageCandidate = typeof candidate.image === "object" && candidate.image !== null
    ? candidate.image as Record<string, unknown>
    : undefined;
  const sourceFormatRaw = readString(imageCandidate?.sourceFormat);
  const allowedImageFormats = new Set(["auto", "url", "dataUri", "base64", "dataverseImage"]);
  const sourceFormat = allowedImageFormats.has(sourceFormatRaw)
    ? sourceFormatRaw as DynamicImageSourceFormat
    : "auto";

  const conditionCandidate = typeof candidate.condition === "object" && candidate.condition !== null
    ? candidate.condition as DynamicContentDefinition["condition"]
    : undefined;
  const relatedItemsCandidate = typeof candidate.relatedItems === "object" && candidate.relatedItems !== null
    ? candidate.relatedItems as DynamicContentDefinition["relatedItems"]
    : undefined;

  const sourcePath = readString(candidate.sourcePath)
    || (kind === "condition" ? conditionCandidate?.path?.displayPath : undefined)
    || (kind === "relatedItems" ? relatedItemsCandidate?.source?.displayPath : undefined)
    || structuredPath?.displayPath
    || readString(candidate.path);

  return {
    id: readString(candidate.id) || `${key}-${index}`,
    key,
    displayName,
    sourcePath: sourcePath || "",
    defaultValue: readString(candidate.defaultValue) || readString(candidate.sample),
    kind,
    image: kind === "image"
      ? {
          sourceFormat,
          mimeType: readString(imageCandidate?.mimeType) || undefined,
          placeholderUrl: readString(imageCandidate?.placeholderUrl) || undefined,
        }
      : undefined,
    condition: kind === "condition" ? conditionCandidate : undefined,
    relatedItems: kind === "relatedItems" ? relatedItemsCandidate : undefined,
    path: kind === "text" || kind === "image" ? structuredPath : undefined,
  };
}

function normalizeDefinitions(values: unknown): DynamicContentDefinition[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const definitions = values
    .map((value, index) => normalizeDefinition(value, index))
    .filter((value): value is DynamicContentDefinition => value !== undefined);

  const unique = new Map<string, DynamicContentDefinition>();
  definitions.forEach((definition) => unique.set(definition.key, definition));
  return Array.from(unique.values());
}

export function parseDynamicContentConfig(value?: string): DynamicContentDefinition[] {
  if (!value?.trim()) {
    return [];
  }

  try {
    return normalizeDefinitions(JSON.parse(value) as unknown);
  } catch {
    return [];
  }
}

export function mergeDefinitions(
  configured: DynamicContentDefinition[],
  persisted: DynamicContentDefinition[],
): DynamicContentDefinition[] {
  const merged = new Map<string, DynamicContentDefinition>();
  configured.forEach((definition) => merged.set(definition.key, definition));
  persisted.forEach((definition) => merged.set(definition.key, definition));
  return Array.from(merged.values());
}

export function parseEmailDocument(
  value: string,
  configuredDefinitions: DynamicContentDefinition[] = [],
): ParsedEmailDocument {
  const match = STATE_PATTERN.exec(value);

  if (!match) {
    return {
      html: value,
      dynamicContent: configuredDefinitions,
      hasEditorState: false,
      warning: value.trim()
        ? "This HTML was imported into an editable Raw HTML block. You can keep it as source or rebuild it with visual blocks."
        : undefined,
    };
  }

  const html = value.slice(0, match.index).trimEnd();

  try {
    const decoded = decodeBase64Utf8(match[1]);
    const state = JSON.parse(decoded) as Partial<EmailEditorState>;
    const persistedDefinitions = normalizeDefinitions(state.dynamicContent);

    const design = state.design as unknown;
    const designRecord = typeof design === "object" && design !== null
      ? design as Record<string, unknown>
      : undefined;
    const isLegacyUnlayerDesign = Boolean(
      designRecord
      && typeof designRecord.body === "object"
      && typeof designRecord.counters === "object",
    );
    const isLandenBlockDesign = Boolean(
      designRecord
      && designRecord.editor === "landen-block-email"
      && designRecord.schemaVersion === 2
      && Array.isArray(designRecord.rows),
    );

    if (state.schemaVersion !== 1 || (!isLegacyUnlayerDesign && !isLandenBlockDesign)) {
      throw new Error("Unsupported editor state");
    }

    return {
      html,
      design: design as StoredEmailDesign,
      dynamicContent: mergeDefinitions(configuredDefinitions, persistedDefinitions),
      hasEditorState: true,
    };
  } catch {
    return {
      html,
      dynamicContent: configuredDefinitions,
      hasEditorState: false,
      warning: "The embedded editor state could not be read, so the existing HTML was preserved in an editable Raw HTML block.",
    };
  }
}

export function serializeEmailDocument(
  html: string,
  design: StoredEmailDesign,
  dynamicContent: DynamicContentDefinition[],
): string {
  const cleanHtml = html.replace(STATE_PATTERN, "").trimEnd();
  const state: EmailEditorState = {
    schemaVersion: 1,
    design,
    dynamicContent,
  };
  const encodedState = encodeBase64Utf8(JSON.stringify(state));
  return `${cleanHtml}\n<!-- ${STATE_MARKER}:${encodedState} -->`;
}
