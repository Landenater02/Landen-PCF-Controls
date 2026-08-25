import {
  DynamicTokenNode,
  EmailAlignment,
  EmailBlock,
  EmailBlockType,
  EmailColumn,
  EmailDynamicDefinitionLike,
  EmailRow,
  EmailSpacing,
  EmailVerticalAlignment,
  LANDEN_EMAIL_EDITOR_MARKER,
  LANDEN_EMAIL_SCHEMA_VERSION,
  LandenEmailDesign,
  RichTextDocument,
} from "./types";
import {
  CONTENT_PADDING,
  copySpacing,
  createDefaultEmailDesign,
  createDynamicTokenNode,
  createEmailColumn,
  createEmailElementId,
  createEmailRow,
  createRichTextDocument,
  definitionMap,
  EMPTY_SPACING,
  inlineNodesFromText,
  isRecord,
  readNumber,
  readPercent,
  readString,
  readTrimmedString,
} from "./factory";
import { normalizeTokenKey } from "../tokens/tokenContracts";

const TOKEN_PATTERN = /\{\{(dts_[a-z0-9_]+)\}\}/gi;

function cloneJson(value: unknown, depth = 0): unknown {
  if (depth > 100) return undefined;
  if (Array.isArray(value)) return value.map((item) => cloneJson(item, depth + 1));
  if (!isRecord(value)) {
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null
      ? value
      : undefined;
  }
  const result: Record<string, unknown> = {};
  Object.entries(value).forEach(([key, item]) => {
    const cloned = cloneJson(item, depth + 1);
    if (cloned !== undefined) result[key] = cloned;
  });
  return result;
}

function parseSpacingString(value: string): EmailSpacing | undefined {
  const parts = value
    .trim()
    .split(/\s+/)
    .map((part) => Number.parseFloat(part))
    .filter((part) => Number.isFinite(part));
  if (parts.length === 0) return undefined;
  const top = parts[0];
  const right = parts.length > 1 ? parts[1] : top;
  const bottom = parts.length > 2 ? parts[2] : top;
  const left = parts.length > 3 ? parts[3] : right;
  return {
    top: readNumber(top, 0, 0, 240),
    right: readNumber(right, 0, 0, 240),
    bottom: readNumber(bottom, 0, 0, 240),
    left: readNumber(left, 0, 0, 240),
  };
}

export function normalizeSpacing(value: unknown, fallback: EmailSpacing): EmailSpacing {
  if (typeof value === "string") return parseSpacingString(value) || copySpacing(fallback);
  if (!isRecord(value)) return copySpacing(fallback);
  return {
    top: readNumber(value.top, fallback.top, 0, 240),
    right: readNumber(value.right, fallback.right, 0, 240),
    bottom: readNumber(value.bottom, fallback.bottom, 0, 240),
    left: readNumber(value.left, fallback.left, 0, 240),
  };
}

function safeColor(value: unknown, fallback: string): string {
  const candidate = readTrimmedString(value);
  if (!candidate || candidate.length > 80) return fallback;
  return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%+-]+\)|hsla?\([\d\s.,%+-]+\)|[a-z]+)$/i.test(candidate)
    ? candidate
    : fallback;
}

function safeFontFamily(value: unknown, fallback: string): string {
  const candidate = readTrimmedString(value);
  return candidate && candidate.length <= 180 && !/[;{}<>]/.test(candidate) ? candidate : fallback;
}

function readAlignment(value: unknown, fallback: EmailAlignment = "left"): EmailAlignment {
  return value === "center" || value === "right" || value === "left" ? value : fallback;
}

function readVerticalAlignment(value: unknown): EmailVerticalAlignment {
  return value === "middle" || value === "bottom" || value === "top" ? value : "top";
}

function readTarget(value: unknown): "_blank" | "_self" {
  return value === "_self" ? "_self" : "_blank";
}

function stableId(value: unknown, fallback: string): string {
  const candidate = readTrimmedString(value);
  if (!candidate) return fallback;
  const normalized = candidate.replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "");
  return normalized || fallback;
}

function normalizeRichNode(
  value: unknown,
  definitions: readonly EmailDynamicDefinitionLike[],
): unknown[] {
  if (!isRecord(value)) return [];
  const type = readTrimmedString(value.type);
  if (type === "dynamicToken") {
    const attrs = isRecord(value.attrs) ? value.attrs : {};
    const key = normalizeTokenKey(readString(attrs.key));
    if (!key) {
      const rawKey = readTrimmedString(attrs.key);
      return rawKey ? [{ type: "text", text: rawKey }] : [];
    }
    const definition = definitionMap(definitions).get(key.toLowerCase());
    return [createDynamicTokenNode(key, readTrimmedString(attrs.label) || definition?.displayName)];
  }
  if (type === "text") {
    const text = readString(value.text);
    const inherited: Record<string, unknown> = {};
    if (Array.isArray(value.marks)) inherited.marks = cloneJson(value.marks);
    return inlineNodesFromText(text, definitions, inherited);
  }
  const result = cloneJson(value);
  if (!isRecord(result)) return [];
  result.type = type || "paragraph";
  if (Array.isArray(value.content)) {
    result.content = value.content.flatMap((child) => normalizeRichNode(child, definitions));
    if ((result.content as unknown[]).length === 0) delete result.content;
  }
  return [result];
}

export function normalizeRichTextDocument(
  value: unknown,
  definitions: readonly EmailDynamicDefinitionLike[] = [],
  fallbackText = "",
  rootType: "paragraph" | "heading" = "paragraph",
  headingLevel: 1 | 2 | 3 | 4 | 5 | 6 = 2,
): RichTextDocument {
  if (!isRecord(value)) return createRichTextDocument(fallbackText, definitions, rootType, headingLevel);
  const normalized = normalizeRichNode(value, definitions)[0];
  if (!isRecord(normalized)) return createRichTextDocument(fallbackText, definitions, rootType, headingLevel);
  if (normalized.type !== "doc") {
    return { type: "doc", content: [normalized] };
  }
  if (!Array.isArray(normalized.content) || normalized.content.length === 0) {
    return createRichTextDocument(fallbackText, definitions, rootType, headingLevel);
  }
  return normalized;
}

function decodeHtmlEntities(value: string): string {
  const decodeCodePoint = (match: string, rawValue: string, radix: number): string => {
    const codePoint = Number.parseInt(rawValue, radix);
    return Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10FFFF
      ? String.fromCodePoint(codePoint)
      : match;
  };
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (match: string, hex: string) => decodeCodePoint(match, hex, 16))
    .replace(/&#([0-9]+);/g, (match: string, decimal: string) => decodeCodePoint(match, decimal, 10));
}

function htmlAttribute(markup: string, name: string): string {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escapedName}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i").exec(markup);
  return match ? decodeHtmlEntities(match[2]) : "";
}

function encodeInvisibleKey(key: string): string {
  const bits = Array.from(key)
    .map((character) => character.charCodeAt(0).toString(2).padStart(8, "0"))
    .join("");
  return `\u2063${bits.replace(/0/g, "\u200B").replace(/1/g, "\u200C")}\u2063`;
}

export function canonicalizeDynamicTokensInHtml(
  html: string,
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): string {
  let result = readString(html);
  const tokenFromPillMarkup = (markup: string): string | undefined => {
    const value = htmlAttribute(markup, "data-merge-tag-value");
    const directKey = normalizeTokenKey(value)
      || normalizeTokenKey(htmlAttribute(markup, "data-landen-dynamic-value"))
      || normalizeTokenKey(htmlAttribute(markup, "data-landen-dynamic-key"));
    if (directKey) return `{{${directKey}}}`;
    const className = htmlAttribute(markup, "class");
    const classKey = /(?:^|\s)landen-dynamic-pill--(dts_[a-z0-9_]+)(?:\s|$)/i.exec(className)?.[1];
    if (classKey) return `{{${classKey}}}`;
    const commentKey = /LANDEN_DYNAMIC_VALUE:(dts_[a-z0-9_]+)/i.exec(markup)?.[1];
    return commentKey ? `{{${commentKey}}}` : undefined;
  };

  result = result.replace(
    /&lt;(code|span)\b(?=(?:(?!&gt;)[\s\S])*(?:data-merge-tag-value|data-landen-dynamic-value|data-landen-dynamic-key|landen-dynamic-pill--))(?:(?!&gt;)[\s\S])*&gt;[\s\S]*?&lt;\/\1&gt;/gi,
    (markup: string) => tokenFromPillMarkup(decodeHtmlEntities(markup)) || markup,
  );

  result = result.replace(
    /<(code|span)\b(?=[^>]*(?:data-merge-tag-value|data-landen-dynamic-value|data-landen-dynamic-key|landen-dynamic-pill--))[^>]*>[\s\S]*?<\/\1>/gi,
    (markup: string) => tokenFromPillMarkup(markup) || markup,
  );
  result = result.replace(
    /<span\b[^>]*>(?:(?!<\/?span\b)[\s\S])*?<!--\s*LANDEN_DYNAMIC_VALUE:(dts_[a-z0-9_]+)\s*-->(?:(?!<\/?span\b)[\s\S])*?<\/span>/gi,
    (_markup: string, key: string) => `{{${key}}}`,
  );

  definitions.forEach((definition) => {
    const key = normalizeTokenKey(definition.key);
    if (!key) return;
    const label = readTrimmedString(definition.displayName);
    if (!label) return;
    const invisible = encodeInvisibleKey(key);
    result = result.split(`${label}${invisible}`).join(`{{${key}}}`);
    result = result.split(`⟦${label}⟧${invisible}`).join(`{{${key}}}`);
    result = result.split(`⟦${label}⟧`).join(`{{${key}}}`);
  });
  return result;
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    canonicalizeDynamicTokensInHtml(html)
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\r/g, "")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function richTextFromHtml(
  html: string,
  definitions: readonly EmailDynamicDefinitionLike[],
  rootType: "paragraph" | "heading",
  headingLevel: 1 | 2 | 3 | 4 | 5 | 6,
): RichTextDocument {
  const plainText = htmlToPlainText(canonicalizeDynamicTokensInHtml(html, definitions));
  const lines = plainText.split(/\n+/);
  const blockNodes = (lines.length > 0 ? lines : [""]).map((line) => {
    const content = inlineNodesFromText(line, definitions);
    return {
      type: rootType,
      ...(rootType === "heading" ? { attrs: { level: headingLevel } } : {}),
      ...(content.length > 0 ? { content } : {}),
    };
  });
  return { type: "doc", content: blockNodes };
}

export function normalizeBlock(
  value: unknown,
  fallbackId: string,
  definitions: readonly EmailDynamicDefinitionLike[],
): EmailBlock | undefined {
  if (!isRecord(value)) return undefined;
  const type = readTrimmedString(value.type) as EmailBlockType;
  const id = stableId(value.id, fallbackId);
  const padding = normalizeSpacing(value.padding, CONTENT_PADDING);
  switch (type) {
    case "paragraph":
      return {
        id,
        type,
        padding,
        content: normalizeRichTextDocument(value.content, definitions),
        htmlFallback: readString(value.htmlFallback)
          ? canonicalizeDynamicTokensInHtml(readString(value.htmlFallback), definitions)
          : undefined,
        align: readAlignment(value.align),
        color: safeColor(value.color, "#242424"),
        fontSize: readNumber(value.fontSize, 16, 8, 96),
        lineHeight: readNumber(value.lineHeight, 1.5, 0.8, 3),
      };
    case "heading": {
      const level = Math.round(readNumber(value.level, 2, 1, 6)) as 1 | 2 | 3 | 4 | 5 | 6;
      return {
        id,
        type,
        padding,
        content: normalizeRichTextDocument(value.content, definitions, "", "heading", level),
        htmlFallback: readString(value.htmlFallback)
          ? canonicalizeDynamicTokensInHtml(readString(value.htmlFallback), definitions)
          : undefined,
        level,
        align: readAlignment(value.align),
        color: safeColor(value.color, "#242424"),
        fontSize: readNumber(value.fontSize, level <= 2 ? 28 : 22, 10, 120),
        lineHeight: readNumber(value.lineHeight, 1.2, 0.8, 3),
      };
    }
    case "button":
      return {
        id,
        type,
        padding,
        label: normalizeRichTextDocument(value.label, definitions, "Button"),
        htmlFallback: readString(value.htmlFallback)
          ? canonicalizeDynamicTokensInHtml(readString(value.htmlFallback), definitions)
          : undefined,
        href: readString(value.href, "#"),
        target: readTarget(value.target),
        align: readAlignment(value.align, "center"),
        color: safeColor(value.color, "#ffffff"),
        backgroundColor: safeColor(value.backgroundColor, "#0f6cbd"),
        borderColor: safeColor(value.borderColor, "#0f6cbd"),
        borderWidth: readNumber(value.borderWidth, 0, 0, 12),
        borderRadius: readNumber(value.borderRadius, 4, 0, 80),
        horizontalPadding: readNumber(value.horizontalPadding, 20, 0, 100),
        verticalPadding: readNumber(value.verticalPadding, 12, 0, 80),
        fontSize: readNumber(value.fontSize, 16, 8, 72),
      };
    case "image":
      return {
        id,
        type,
        padding,
        src: readString(value.src),
        alt: readString(value.alt),
        href: readString(value.href),
        target: readTarget(value.target),
        align: readAlignment(value.align, "center"),
        width: readNumber(value.width, 600, 1, 2400),
      };
    case "divider":
      return {
        id,
        type,
        padding,
        color: safeColor(value.color, "#d1d1d1"),
        thickness: readNumber(value.thickness, 1, 1, 20),
        style: value.style === "dashed" || value.style === "dotted" ? value.style : "solid",
      };
    case "spacer":
      return { id, type, padding, height: readNumber(value.height, 24, 0, 600) };
    case "html":
      return { id, type, padding, html: canonicalizeDynamicTokensInHtml(readString(value.html), definitions) };
    default:
      return undefined;
  }
}

export function createEmailBlock(
  type: EmailBlockType,
  initial: Record<string, unknown> = {},
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): EmailBlock {
  const id = readTrimmedString(initial.id) || createEmailElementId(type);
  const defaultValue: Record<string, unknown> = { ...initial, id, type };
  if (type === "paragraph" && !defaultValue.content) defaultValue.content = createRichTextDocument();
  if (type === "heading" && !defaultValue.content) {
    defaultValue.content = createRichTextDocument("Heading", definitions, "heading", 2);
  }
  if (type === "button" && !defaultValue.label) defaultValue.label = createRichTextDocument("Button");
  const block = normalizeBlock(defaultValue, id, definitions);
  if (!block) throw new Error(`Unsupported email block type: ${type}`);
  return block;
}

function normalizeColumn(
  value: unknown,
  fallbackId: string,
  fallbackWidth: number,
  definitions: readonly EmailDynamicDefinitionLike[],
): EmailColumn | undefined {
  if (!isRecord(value)) return undefined;
  const blocks = Array.isArray(value.blocks)
    ? value.blocks
      .map((block, index) => normalizeBlock(block, `${fallbackId}_block_${index + 1}`, definitions))
      .filter((block): block is EmailBlock => Boolean(block))
    : [];
  return {
    id: stableId(value.id, fallbackId),
    width: readPercent(value.width, fallbackWidth),
    verticalAlign: readVerticalAlignment(value.verticalAlign),
    padding: normalizeSpacing(value.padding, EMPTY_SPACING),
    blocks,
  };
}

function normalizeColumnWidths(columns: EmailColumn[]): EmailColumn[] {
  const total = columns.reduce((sum, column) => sum + column.width, 0) || 100;
  return columns.map((column) => ({ ...column, width: (column.width / total) * 100 }));
}

function normalizeRow(
  value: unknown,
  fallbackId: string,
  definitions: readonly EmailDynamicDefinitionLike[],
): EmailRow | undefined {
  if (!isRecord(value)) return undefined;
  const rawColumns = Array.isArray(value.columns) ? value.columns : [];
  const fallbackWidth = rawColumns.length > 0 ? 100 / rawColumns.length : 100;
  const columns = rawColumns
    .map((column, index) => normalizeColumn(column, `${fallbackId}_column_${index + 1}`, fallbackWidth, definitions))
    .filter((column): column is EmailColumn => Boolean(column));
  if (columns.length === 0) columns.push(createEmailColumn());
  return {
    id: stableId(value.id, fallbackId),
    backgroundColor: readTrimmedString(value.backgroundColor)
      ? safeColor(value.backgroundColor, "transparent")
      : undefined,
    padding: normalizeSpacing(value.padding, EMPTY_SPACING),
    columns: normalizeColumnWidths(columns),
  };
}

export function isLandenEmailDesign(value: unknown): value is LandenEmailDesign {
  return isRecord(value)
    && value.schemaVersion === LANDEN_EMAIL_SCHEMA_VERSION
    && value.editor === LANDEN_EMAIL_EDITOR_MARKER
    && Array.isArray(value.rows);
}

export function normalizeLandenEmailDesign(
  value: unknown,
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): LandenEmailDesign {
  if (!isRecord(value)) return createDefaultEmailDesign();
  const rawSettings = isRecord(value.settings) ? value.settings : {};
  const rawRows = Array.isArray(value.rows) ? value.rows : [];
  const rows = rawRows
    .map((row, index) => normalizeRow(row, `row_${index + 1}`, definitions))
    .filter((row): row is EmailRow => Boolean(row));
  if (rows.length === 0) rows.push(createDefaultEmailDesign().rows[0]);
  return {
    schemaVersion: LANDEN_EMAIL_SCHEMA_VERSION,
    editor: LANDEN_EMAIL_EDITOR_MARKER,
    id: stableId(value.id, "landen_email_design"),
    settings: {
      contentWidth: readNumber(rawSettings.contentWidth, 600, 320, 1200),
      backgroundColor: safeColor(rawSettings.backgroundColor, "#f3f2f1"),
      contentBackgroundColor: safeColor(rawSettings.contentBackgroundColor, "#ffffff"),
      fontFamily: safeFontFamily(rawSettings.fontFamily, "Arial, Helvetica, sans-serif"),
      textColor: safeColor(rawSettings.textColor, "#242424"),
      language: readTrimmedString(rawSettings.language, "en").replace(/[^a-z0-9-]/gi, "") || "en",
      preheaderText: readString(rawSettings.preheaderText) || undefined,
    },
    rows,
  };
}

function parseUnknownJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

export function importEmailDesign(
  value: unknown,
  fallbackExportedHtml = "",
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): LandenEmailDesign {
  const parsed = parseUnknownJson(value);
  if (isLandenEmailDesign(parsed)) return normalizeLandenEmailDesign(parsed, definitions);
  if (isRecord(parsed) && isLandenEmailDesign(parsed.design)) {
    return normalizeLandenEmailDesign(parsed.design, definitions);
  }
  return normalizeLandenEmailDesign(createDefaultEmailDesign(), definitions);
}

export function addBlockToDesign(
  design: LandenEmailDesign,
  rowId: string,
  columnId: string,
  block: EmailBlock,
  index?: number,
): LandenEmailDesign {
  const normalized = normalizeLandenEmailDesign(design);
  const candidate = normalizeBlock(block, block.id || createEmailElementId(block.type), []);
  if (!candidate) return normalized;
  return {
    ...normalized,
    rows: normalized.rows.map((row) => row.id !== rowId ? row : {
      ...row,
      columns: row.columns.map((column) => {
        if (column.id !== columnId) return column;
        const blocks = [...column.blocks];
        const insertionIndex = index === undefined
          ? blocks.length
          : Math.max(0, Math.min(blocks.length, Math.floor(index)));
        blocks.splice(insertionIndex, 0, candidate);
        return { ...column, blocks };
      }),
    }),
  };
}

export function extractDynamicTokenKeys(value: unknown): string[] {
  const keys = new Set<string>();
  const visit = (node: unknown): void => {
    if (typeof node === "string") {
      TOKEN_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = TOKEN_PATTERN.exec(node)) !== null) keys.add(match[1]);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!isRecord(node)) return;
    if (node.type === "dynamicToken" && isRecord(node.attrs)) {
      const key = normalizeTokenKey(readString(node.attrs.key));
      if (key) keys.add(key);
    }
    Object.values(node).forEach(visit);
  };
  visit(value);
  return Array.from(keys);
}
