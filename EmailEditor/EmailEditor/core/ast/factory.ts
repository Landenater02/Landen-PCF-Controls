import {
  DynamicTokenNode,
  EmailAlignment,
  EmailBlock,
  EmailBlockType,
  EmailColumn,
  EmailDesignSettings,
  EmailDynamicDefinitionLike,
  EmailRow,
  EmailSpacing,
  LANDEN_EMAIL_EDITOR_MARKER,
  LANDEN_EMAIL_SCHEMA_VERSION,
  LandenEmailDesign,
  RichTextDocument,
} from "./types";
import { normalizeTokenKey } from "../tokens/tokenContracts";

let idCounter = 0;
const VALID_TOKEN_KEY = /^dts_[a-z0-9_]+$/i;
const TOKEN_PATTERN = /\{\{(dts_[a-z0-9_]+)\}\}/gi;
export const EMPTY_SPACING: EmailSpacing = { top: 0, right: 0, bottom: 0, left: 0 };
export const CONTENT_PADDING: EmailSpacing = { top: 10, right: 20, bottom: 10, left: 20 };

export function readString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function readTrimmedString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function readNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(readString(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

export function readPercent(value: unknown, fallback: number): number {
  return readNumber(value, fallback, 1, 100);
}

export function copySpacing(value: EmailSpacing): EmailSpacing {
  return { top: value.top, right: value.right, bottom: value.bottom, left: value.left };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function extractValidTokenKey(value: unknown): string | undefined {
  const candidate = readTrimmedString(value)
    .replace(/^\{\{\s*/, "")
    .replace(/\s*\}\}$/, "");
  return VALID_TOKEN_KEY.test(candidate) ? candidate : undefined;
}

export function definitionMap(
  definitions: readonly EmailDynamicDefinitionLike[],
): Map<string, EmailDynamicDefinitionLike> {
  const result = new Map<string, EmailDynamicDefinitionLike>();
  definitions.forEach((definition) => {
    const key = normalizeTokenKey(definition.key);
    if (key) result.set(key.toLowerCase(), definition);
  });
  return result;
}

export function createEmailElementId(prefix = "email"): string {
  idCounter += 1;
  const safePrefix = prefix.replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "") || "email";
  return `${safePrefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function createDynamicTokenNode(key: string, label?: string): DynamicTokenNode {
  const normalized = normalizeTokenKey(key);
  if (!normalized) throw new Error(`Invalid dynamic token key: ${key}`);
  return {
    type: "dynamicToken",
    attrs: {
      key: normalized,
      label: label?.trim() || normalized.replace(/^dts_/i, "").replace(/_/g, " "),
    },
  };
}

export function inlineNodesFromText(
  value: string,
  definitions: readonly EmailDynamicDefinitionLike[],
  inherited?: Record<string, unknown>,
): unknown[] {
  const nodes: unknown[] = [];
  const definitionsByKey = definitionMap(definitions);
  let cursor = 0;
  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(value)) !== null) {
    if (match.index > cursor) {
      nodes.push({ ...inherited, type: "text", text: value.slice(cursor, match.index) });
    }
    const key = match[1];
    const definition = definitionsByKey.get(key.toLowerCase());
    nodes.push(createDynamicTokenNode(key, definition?.displayName));
    cursor = match.index + match[0].length;
  }
  if (cursor < value.length) nodes.push({ ...inherited, type: "text", text: value.slice(cursor) });
  return nodes;
}

export function createRichTextDocument(
  text = "",
  definitions: readonly EmailDynamicDefinitionLike[] = [],
  rootType: "paragraph" | "heading" = "paragraph",
  headingLevel: 1 | 2 | 3 | 4 | 5 | 6 = 2,
): RichTextDocument {
  const content = inlineNodesFromText(text, definitions);
  return {
    type: "doc",
    content: [{
      type: rootType,
      ...(rootType === "heading" ? { attrs: { level: headingLevel } } : {}),
      ...(content.length > 0 ? { content } : {}),
    }],
  };
}

export function createEmailColumn(width = 100, blocks?: EmailBlock[]): EmailColumn {
  return {
    id: createEmailElementId("column"),
    width: readPercent(width, 100),
    verticalAlign: "top",
    padding: copySpacing(EMPTY_SPACING),
    blocks: blocks ? [...blocks] : [],
  };
}

export function createEmailRow(columnCount = 1): EmailRow {
  const safeCount = Math.round(readNumber(columnCount, 1, 1, 4));
  return {
    id: createEmailElementId("row"),
    padding: copySpacing(EMPTY_SPACING),
    columns: Array.from({ length: safeCount }, () => createEmailColumn(100 / safeCount)),
  };
}

export function createDefaultEmailDesign(): LandenEmailDesign {
  const row = createEmailRow(1);
  row.columns[0].blocks.push({
    id: createEmailElementId("paragraph"),
    type: "paragraph",
    padding: copySpacing(CONTENT_PADDING),
    content: createRichTextDocument(),
    align: "left",
    color: "#242424",
    fontSize: 16,
    lineHeight: 1.5,
  });
  return {
    schemaVersion: LANDEN_EMAIL_SCHEMA_VERSION,
    editor: LANDEN_EMAIL_EDITOR_MARKER,
    id: createEmailElementId("design"),
    settings: {
      contentWidth: 600,
      backgroundColor: "#f3f2f1",
      contentBackgroundColor: "#ffffff",
      fontFamily: "Arial, Helvetica, sans-serif",
      textColor: "#242424",
      language: "en",
    },
    rows: [row],
  };
}
