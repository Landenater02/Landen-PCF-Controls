/**
 * Framework-independent email body model.
 *
 * Rich text is stored as generic ProseMirror/Tiptap JSON so this module does
 * not depend on a particular React or editor version. Dynamic values are
 * atomic `dynamicToken` nodes in authoring state and are rendered as the
 * unchanged `{{dts_*}}` contract consumed by the delivery flow.
 */

export const LANDEN_EMAIL_SCHEMA_VERSION = 2 as const;
export const LANDEN_EMAIL_EDITOR_MARKER = "landen-block-email" as const;

export type EmailBlockType =
  | "paragraph"
  | "heading"
  | "button"
  | "image"
  | "divider"
  | "spacer"
  | "html";

export type EmailAlignment = "left" | "center" | "right";
export type EmailVerticalAlignment = "top" | "middle" | "bottom";

/** Tiptap-compatible JSON without importing Tiptap into the persistence layer. */
export type RichTextDocument = Record<string, unknown>;

export interface DynamicTokenNode {
  type: "dynamicToken";
  attrs: {
    key: string;
    label: string;
  };
}

/** Structural subset accepted from the existing dynamic-content configuration. */
export interface EmailDynamicDefinitionLike {
  key: string;
  displayName?: string;
  kind?: string;
  image?: {
    sourceFormat?: string;
    mimeType?: string;
    placeholderUrl?: string;
  };
}

export interface EmailSpacing {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EmailDesignSettings {
  contentWidth: number;
  backgroundColor: string;
  contentBackgroundColor: string;
  fontFamily: string;
  textColor: string;
  language: string;
  preheaderText?: string;
}

interface EmailBlockBase {
  id: string;
  type: EmailBlockType;
  padding: EmailSpacing;
}

export interface EmailParagraphBlock extends EmailBlockBase {
  type: "paragraph";
  content: RichTextDocument;
  /** Exact legacy markup used until the structured value is first edited. */
  htmlFallback?: string;
  align: EmailAlignment;
  color: string;
  fontSize: number;
  lineHeight: number;
}

export interface EmailHeadingBlock extends EmailBlockBase {
  type: "heading";
  content: RichTextDocument;
  /** Exact legacy markup used until the structured value is first edited. */
  htmlFallback?: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  align: EmailAlignment;
  color: string;
  fontSize: number;
  lineHeight: number;
}

export interface EmailButtonBlock extends EmailBlockBase {
  type: "button";
  label: RichTextDocument;
  /** Exact legacy label markup used until the structured value is first edited. */
  htmlFallback?: string;
  href: string;
  target: "_blank" | "_self";
  align: EmailAlignment;
  color: string;
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  horizontalPadding: number;
  verticalPadding: number;
  fontSize: number;
}

export interface EmailImageBlock extends EmailBlockBase {
  type: "image";
  /** A literal URL, data URI, or an unchanged {{dts_*}} value. */
  src: string;
  alt: string;
  href: string;
  target: "_blank" | "_self";
  align: EmailAlignment;
  width: number;
}

export interface EmailDividerBlock extends EmailBlockBase {
  type: "divider";
  color: string;
  thickness: number;
  style: "solid" | "dashed" | "dotted";
  width: number;
  align: EmailAlignment;
}

export interface EmailSpacerBlock extends EmailBlockBase {
  type: "spacer";
  height: number;
}

export interface EmailHtmlBlock extends EmailBlockBase {
  type: "html";
  /** Deliberately raw author-authored HTML. Dynamic pill markup is collapsed on import. */
  html: string;
}

export type EmailBlock =
  | EmailParagraphBlock
  | EmailHeadingBlock
  | EmailButtonBlock
  | EmailImageBlock
  | EmailDividerBlock
  | EmailSpacerBlock
  | EmailHtmlBlock;

export interface EmailColumn {
  id: string;
  /** Percentage of the row width. Normalization makes all row widths total 100. */
  width: number;
  verticalAlign: EmailVerticalAlignment;
  backgroundColor?: string;
  padding: EmailSpacing;
  blocks: EmailBlock[];
}

export interface EmailRow {
  id: string;
  backgroundColor?: string;
  contentBackgroundColor?: string;
  padding: EmailSpacing;
  columns: EmailColumn[];
}

export interface LandenEmailDesign {
  schemaVersion: typeof LANDEN_EMAIL_SCHEMA_VERSION;
  editor: typeof LANDEN_EMAIL_EDITOR_MARKER;
  id: string;
  settings: EmailDesignSettings;
  rows: EmailRow[];
}

const TOKEN_PATTERN = /\{\{(dts_[a-z0-9_]+)\}\}/gi;
const VALID_TOKEN_KEY = /^dts_[a-z0-9_]+$/i;
const EMPTY_SPACING: EmailSpacing = { top: 0, right: 0, bottom: 0, left: 0 };
const CONTENT_PADDING: EmailSpacing = { top: 10, right: 20, bottom: 10, left: 20 };
let idCounter = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function readTrimmedString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function readNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const parsed = typeof value === "number" ? value : Number.parseFloat(readString(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

function readPercent(value: unknown, fallback: number): number {
  return readNumber(value, fallback, 1, 100);
}

function copySpacing(value: EmailSpacing): EmailSpacing {
  return { top: value.top, right: value.right, bottom: value.bottom, left: value.left };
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

function normalizeSpacing(value: unknown, fallback: EmailSpacing): EmailSpacing {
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

/** IDs are for editor operations only and never affect deterministic HTML rendering. */
export function createEmailElementId(prefix = "email"): string {
  idCounter += 1;
  const safePrefix = prefix.replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "") || "email";
  return `${safePrefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function normalizeTokenKey(value: unknown): string | undefined {
  const candidate = readTrimmedString(value)
    .replace(/^\{\{\s*/, "")
    .replace(/\s*\}\}$/, "");
  return VALID_TOKEN_KEY.test(candidate) ? candidate : undefined;
}

function definitionMap(
  definitions: readonly EmailDynamicDefinitionLike[],
): Map<string, EmailDynamicDefinitionLike> {
  const result = new Map<string, EmailDynamicDefinitionLike>();
  definitions.forEach((definition) => {
    const key = normalizeTokenKey(definition.key);
    if (key) result.set(key.toLowerCase(), definition);
  });
  return result;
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

function inlineNodesFromText(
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

function normalizeRichNode(
  value: unknown,
  definitions: readonly EmailDynamicDefinitionLike[],
): unknown[] {
  if (!isRecord(value)) return [];
  const type = readTrimmedString(value.type);
  if (type === "dynamicToken") {
    const attrs = isRecord(value.attrs) ? value.attrs : {};
    const key = normalizeTokenKey(attrs.key);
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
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

/** Converts editor-only pill markup and legacy friendly markers to runtime tokens. */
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

  // Previous builds could HTML-encode the pill markup when it was dropped
  // into the Raw HTML tool. Match only opening tags with pill attributes so a
  // surrounding encoded span cannot consume unrelated content.
  result = result.replace(
    /&lt;(code|span)\b(?=(?:(?!&gt;)[\s\S])*(?:data-merge-tag-value|data-landen-dynamic-value|data-landen-dynamic-key|landen-dynamic-pill--))(?:(?!&gt;)[\s\S])*&gt;[\s\S]*?&lt;\/\1&gt;/gi,
    (markup: string) => tokenFromPillMarkup(decodeHtmlEntities(markup)) || markup,
  );

  // The lookahead is intentionally limited to the opening tag. Without that
  // constraint an ordinary wrapper span around a pill could match first and
  // replacing it would discard all text adjacent to the nested pill.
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

/**
 * Removes active browser content from author-authored HTML before it becomes
 * delivery HTML. This intentionally leaves ordinary email markup, inline CSS,
 * Outlook conditional comments, and dynamic tokens untouched. It is a safety
 * boundary, not a general-purpose HTML purifier.
 */
export function sanitizeEmailHtmlFragment(
  html: string,
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): string {
  let result = canonicalizeDynamicTokensInHtml(html, definitions);
  result = result
    .replace(/<(script|iframe|object|embed|applet|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(?:script|iframe|object|embed|applet|form|input|button|textarea|select|option|base|meta|link)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+style\s*=\s*(["'])(?:(?!\1)[\s\S])*(?:expression\s*\(|javascript\s*:|vbscript\s*:)(?:(?!\1)[\s\S])*\1/gi, "");

  // Evaluate each style element independently; a single greedy expression
  // would otherwise remove an adjacent safe style block along with a later
  // unsafe one.
  result = result.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, (markup: string) => (
    /(?:expression\s*\(|javascript\s*:|vbscript\s*:)/i.test(markup) ? "" : markup
  ));

  result = result.replace(
    /\s+(href|src|xlink:href|action|formaction)\s*=\s*(["'])([\s\S]*?)\2/gi,
    (_attribute: string, name: string, quote: string, rawValue: string) => {
      const decoded = decodeHtmlEntities(rawValue);
      const compact = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
      return /^(?:javascript|vbscript):/i.test(compact)
        || (/^data:/i.test(compact) && !/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(compact))
        ? ""
        : ` ${name}=${quote}${rawValue}${quote}`;
    },
  );
  result = result.replace(
    /\s+(href|src|xlink:href|action|formaction)\s*=\s*([^\s"'=<>`]+)/gi,
    (_attribute: string, name: string, rawValue: string) => {
      const decoded = decodeHtmlEntities(rawValue);
      const compact = decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
      return /^(?:javascript|vbscript):/i.test(compact)
        || (/^data:/i.test(compact) && !/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(compact))
        ? ""
        : ` ${name}=${rawValue}`;
    },
  );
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

function normalizeBlock(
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
        width: readPercent(value.width, 100),
        align: readAlignment(value.align, "center"),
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

export function createEmailColumn(width = 100, blocks?: EmailBlock[]): EmailColumn {
  return {
    id: createEmailElementId("column"),
    width: readPercent(width, 100),
    verticalAlign: "top",
    padding: copySpacing(EMPTY_SPACING),
    blocks: blocks ? blocks.map((block) => normalizeBlock(block, block.id, [])).filter((block): block is EmailBlock => Boolean(block)) : [],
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
  row.columns[0].blocks.push(createEmailBlock("paragraph"));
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

export function isLandenEmailDesign(value: unknown): value is LandenEmailDesign {
  return isRecord(value)
    && value.schemaVersion === LANDEN_EMAIL_SCHEMA_VERSION
    && value.editor === LANDEN_EMAIL_EDITOR_MARKER
    && Array.isArray(value.rows);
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
    backgroundColor: readTrimmedString(value.backgroundColor)
      ? safeColor(value.backgroundColor, "transparent")
      : undefined,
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
    contentBackgroundColor: readTrimmedString(value.contentBackgroundColor)
      ? safeColor(value.contentBackgroundColor, "transparent")
      : undefined,
    padding: normalizeSpacing(value.padding, EMPTY_SPACING),
    columns: normalizeColumnWidths(columns),
  };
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

function legacyLexicalToHtml(value: string): string {
  try {
    const parsed = JSON.parse(value) as unknown;
    const render = (node: unknown): string => {
      if (Array.isArray(node)) return node.map(render).join("");
      if (!isRecord(node)) return "";
      const type = readTrimmedString(node.type);
      if (type === "merge_tag") {
        const properties = isRecord(node.properties) ? node.properties : {};
        const key = normalizeTokenKey(properties.value);
        return key ? `{{${key}}}` : "";
      }
      if (type === "linebreak" || type === "hardBreak") return "<br />";
      let children = Array.isArray(node.children)
        ? node.children.map(render).join("")
        : Array.isArray(node.content)
          ? node.content.map(render).join("")
          : escapeHtml(readString(node.text));
      const format = typeof node.format === "number" ? node.format : 0;
      if (format & 1) children = `<strong>${children}</strong>`;
      if (format & 2) children = `<em>${children}</em>`;
      if (format & 4) children = `<s>${children}</s>`;
      if (format & 8) children = `<u>${children}</u>`;
      if (format & 16) children = `<code>${children}</code>`;
      switch (type) {
        case "paragraph":
        case "extended-paragraph":
          return `<p>${children || "<br />"}</p>`;
        case "heading":
        case "heading-paragraph":
          return `<h2>${children || "<br />"}</h2>`;
        case "listitem":
          return `<li>${children}</li>`;
        case "list":
          return node.listType === "number" ? `<ol>${children}</ol>` : `<ul>${children}</ul>`;
        case "link": {
          const href = escapeAttribute(readString(node.url));
          return `<a href="${href}">${children}</a>`;
        }
        default:
          return children;
      }
    };
    return render(parsed);
  } catch {
    return "";
  }
}

function legacyLineHeight(value: unknown, fallback: number): number {
  const candidate = readTrimmedString(value);
  if (candidate.endsWith("%")) return readNumber(candidate, fallback * 100, 80, 300) / 100;
  return readNumber(value, fallback, 0.8, 3);
}

function legacyImageSource(
  value: unknown,
  definitions: readonly EmailDynamicDefinitionLike[],
): { src: string; width?: number } {
  // Design JSON normally carries a raw URL, but older exports occasionally
  // persisted an HTML-encoded query string. Decode once here so delivery
  // rendering does not produce `&amp;amp;` and placeholder matching still works.
  const source = decodeHtmlEntities(isRecord(value) ? readString(value.url) : readString(value));
  const sourceWidth = isRecord(value) ? readNumber(value.width, 0, 0, 2400) : 0;
  for (const definition of definitions) {
    if (definition.kind !== "image") continue;
    const key = normalizeTokenKey(definition.key);
    if (!key) continue;
    const configured = readTrimmedString(definition.image?.placeholderUrl);
    const generated = `https://placehold.co/720x300/e8f3fc/0f548c.png?text=${encodeURIComponent(`${definition.displayName || "Dynamic image"} (dynamic image)`)}`;
    if (source && (source === configured || source === generated)) {
      const isBase64 = definition.image?.sourceFormat === "base64";
      const mimeType = readTrimmedString(definition.image?.mimeType, "image/png");
      return { src: isBase64 ? `data:${mimeType};base64,{{${key}}}` : `{{${key}}}`, width: sourceWidth || undefined };
    }
  }
  return { src: source, width: sourceWidth || undefined };
}

function legacyBlock(
  value: unknown,
  fallbackId: string,
  definitions: readonly EmailDynamicDefinitionLike[],
): EmailBlock | undefined {
  if (!isRecord(value)) return undefined;
  const legacyType = readTrimmedString(value.type).toLowerCase();
  const values = isRecord(value.values) ? value.values : {};
  const id = stableId(value.id, fallbackId);
  const padding = normalizeSpacing(values.containerPadding || values.padding, CONTENT_PADDING);
  const common: Record<string, unknown> = { id, padding };
  if (legacyType === "text" || legacyType === "paragraph") {
    const lexical = readString(values.textJson);
    const html = canonicalizeDynamicTokensInHtml(
      readString(values.text) || (lexical ? legacyLexicalToHtml(lexical) : ""),
      definitions,
    );
    return normalizeBlock({
      ...common,
      type: "paragraph",
      content: richTextFromHtml(html, definitions, "paragraph", 2),
      htmlFallback: html || undefined,
      align: values.textAlign,
      color: values.color,
      fontSize: values.fontSize,
      lineHeight: legacyLineHeight(values.lineHeight, 1.5),
    }, id, definitions);
  }
  if (legacyType === "heading") {
    const html = canonicalizeDynamicTokensInHtml(readString(values.text), definitions);
    const levelMatch = /h([1-6])/i.exec(readTrimmedString(values.headingType));
    const level = (levelMatch ? Number.parseInt(levelMatch[1], 10) : 2) as 1 | 2 | 3 | 4 | 5 | 6;
    return normalizeBlock({
      ...common,
      type: "heading",
      content: richTextFromHtml(html, definitions, "heading", level),
      htmlFallback: html || undefined,
      level,
      align: values.textAlign,
      color: values.color,
      fontSize: values.fontSize,
      lineHeight: legacyLineHeight(values.lineHeight, 1.2),
    }, id, definitions);
  }
  if (legacyType === "button") {
    const action = isRecord(values.action) ? values.action : {};
    const attrs = isRecord(action.attrs) ? action.attrs : {};
    const colors = isRecord(values.buttonColors) ? values.buttonColors : {};
    const border = isRecord(values.border) ? values.border : {};
    const labelHtml = canonicalizeDynamicTokensInHtml(readString(values.text), definitions);
    const buttonPadding = parseSpacingString(readString(values.padding));
    return normalizeBlock({
      ...common,
      type: "button",
      label: richTextFromHtml(labelHtml, definitions, "paragraph", 2),
      htmlFallback: labelHtml || undefined,
      href: readString(attrs.href) || readString(values.href) || "#",
      target: attrs.target,
      align: values.textAlign,
      color: colors.color || values.color,
      backgroundColor: colors.backgroundColor || values.backgroundColor,
      borderColor: border.borderColor || values.borderColor,
      borderWidth: border.borderWidth || values.borderWidth,
      borderRadius: values.borderRadius,
      horizontalPadding: buttonPadding?.left,
      verticalPadding: buttonPadding?.top,
      fontSize: values.fontSize,
    }, id, definitions);
  }
  if (legacyType === "image") {
    const source = legacyImageSource(values.src, definitions);
    const action = isRecord(values.action) ? values.action : {};
    const attrs = isRecord(action.attrs) ? action.attrs : {};
    return normalizeBlock({
      ...common,
      type: "image",
      src: source.src,
      alt: values.altText,
      href: attrs.href,
      target: attrs.target,
      align: values.textAlign,
      width: source.width || values.width,
    }, id, definitions);
  }
  if (legacyType === "divider") {
    const border = isRecord(values.border) ? values.border : {};
    return normalizeBlock({
      ...common,
      type: "divider",
      color: border.borderTopColor || values.color,
      thickness: border.borderTopWidth || values.thickness,
      style: border.borderTopStyle || values.style,
      width: values.width,
      align: values.textAlign,
    }, id, definitions);
  }
  if (legacyType === "spacer") {
    return normalizeBlock({ ...common, type: "spacer", height: values.height }, id, definitions);
  }
  if (legacyType === "html") {
    return normalizeBlock({
      ...common,
      type: "html",
      html: canonicalizeDynamicTokensInHtml(readString(values.html), definitions),
    }, id, definitions);
  }
  const fallbackMarkup = readString(values.html) || readString(values.text);
  return fallbackMarkup
    ? normalizeBlock({ ...common, type: "html", html: fallbackMarkup }, id, definitions)
    : undefined;
}

function legacyColumnWidths(row: Record<string, unknown>, count: number): number[] {
  const values = isRecord(row.values) ? row.values : {};
  const columns = Array.isArray(values.columns) ? values.columns : [];
  const rawWidths = columns.map((column) => {
    if (isRecord(column)) return readNumber(column.width, 0, 0, 100);
    return readNumber(column, 0, 0, 100);
  });
  if (rawWidths.length !== count || rawWidths.some((width) => width <= 0)) {
    return Array.from({ length: count }, () => 100 / Math.max(1, count));
  }
  const total = rawWidths.reduce((sum, width) => sum + width, 0);
  return rawWidths.map((width) => (width / total) * 100);
}

function extractBodyHtml(value: string): string {
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(value);
  return body ? body[1].trim() : value.trim();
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

/** Imports the subset of Unlayer's JSON design that maps to the stable block model. */
export function migrateLegacyEmailDesign(
  legacyValue: unknown,
  fallbackExportedHtml = "",
  definitions: readonly EmailDynamicDefinitionLike[] = [],
): LandenEmailDesign {
  const parsed = parseUnknownJson(legacyValue);
  const wrapper = isRecord(parsed) && isRecord(parsed.design) ? parsed.design : parsed;
  if (isLandenEmailDesign(wrapper)) return normalizeLandenEmailDesign(wrapper, definitions);
  const legacy = isRecord(wrapper) ? wrapper : {};
  const body = isRecord(legacy.body) ? legacy.body : {};
  const legacyRows = [
    ...(Array.isArray(body.headers) ? body.headers : []),
    ...(Array.isArray(body.rows) ? body.rows : []),
    ...(Array.isArray(body.footers) ? body.footers : []),
  ];
  const rows: EmailRow[] = [];
  legacyRows.forEach((rawRow, rowIndex) => {
    if (!isRecord(rawRow)) return;
    const rawColumns = Array.isArray(rawRow.columns) ? rawRow.columns : [];
    if (rawColumns.length === 0) return;
    const widths = legacyColumnWidths(rawRow, rawColumns.length);
    const rowValues = isRecord(rawRow.values) ? rawRow.values : {};
    const columns = rawColumns.map((rawColumn, columnIndex): EmailColumn => {
      const column = isRecord(rawColumn) ? rawColumn : {};
      const contents = Array.isArray(column.contents) ? column.contents : [];
      const blocks = contents
        .map((content, blockIndex) => legacyBlock(
          content,
          `row_${rowIndex + 1}_column_${columnIndex + 1}_block_${blockIndex + 1}`,
          definitions,
        ))
        .filter((block): block is EmailBlock => Boolean(block));
      return {
        id: stableId(column.id, `row_${rowIndex + 1}_column_${columnIndex + 1}`),
        width: widths[columnIndex],
        verticalAlign: readVerticalAlignment(column.verticalAlign),
        backgroundColor: readTrimmedString(column.backgroundColor)
          ? safeColor(column.backgroundColor, "transparent")
          : undefined,
        padding: normalizeSpacing(column.padding, EMPTY_SPACING),
        blocks,
      };
    });
    rows.push({
      id: stableId(rawRow.id, `row_${rowIndex + 1}`),
      backgroundColor: readTrimmedString(rowValues.backgroundColor)
        ? safeColor(rowValues.backgroundColor, "transparent")
        : undefined,
      contentBackgroundColor: readTrimmedString(rowValues.contentBackgroundColor)
        ? safeColor(rowValues.contentBackgroundColor, "transparent")
        : undefined,
      padding: normalizeSpacing(rowValues.padding, EMPTY_SPACING),
      columns: normalizeColumnWidths(columns),
    });
  });

  if (rows.length === 0 && fallbackExportedHtml.trim()) {
    const row = createEmailRow(1);
    row.columns[0].blocks.push(createEmailBlock("html", {
      html: canonicalizeDynamicTokensInHtml(extractBodyHtml(fallbackExportedHtml), definitions),
      padding: EMPTY_SPACING,
    }, definitions));
    rows.push(row);
  }
  if (rows.length === 0) return createDefaultEmailDesign();

  const bodyValues = isRecord(body.values) ? body.values : {};
  return normalizeLandenEmailDesign({
    schemaVersion: LANDEN_EMAIL_SCHEMA_VERSION,
    editor: LANDEN_EMAIL_EDITOR_MARKER,
    id: stableId(legacy.id, "migrated_email_design"),
    settings: {
      contentWidth: bodyValues.contentWidth,
      backgroundColor: bodyValues.backgroundColor,
      contentBackgroundColor: bodyValues.contentBackgroundColor,
      fontFamily: bodyValues.fontFamily,
      textColor: bodyValues.textColor,
      language: bodyValues.language,
    },
    rows,
  }, definitions);
}

/** Accepts new schema JSON, a wrapper with `design`, or a legacy Unlayer design. */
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
  return migrateLegacyEmailDesign(parsed, fallbackExportedHtml, definitions);
}

/** Immutable insertion helper used by drag/drop and toolbox actions. */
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
      const key = normalizeTokenKey(node.attrs.key);
      if (key) keys.add(key);
    }
    Object.values(node).forEach(visit);
  };
  visit(value);
  return Array.from(keys);
}

function safeHref(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const compact = trimmed.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (/^(?:javascript|vbscript|data):/i.test(compact)) return "#";
  return trimmed;
}

function safeImageSource(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const compact = trimmed.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (/^(?:javascript|vbscript):/i.test(compact)) return "";
  if (/^data:/i.test(compact) && !/^data:image\/(?:png|gif|jpe?g|webp);base64,/i.test(compact)) return "";
  return trimmed;
}

function renderTextMarks(value: string, marks: unknown): string {
  if (!Array.isArray(marks)) return value;
  return marks.reduce((current, rawMark) => {
    if (!isRecord(rawMark)) return current;
    const type = readTrimmedString(rawMark.type);
    const attrs = isRecord(rawMark.attrs) ? rawMark.attrs : {};
    switch (type) {
      case "bold": return `<strong>${current}</strong>`;
      case "italic": return `<em>${current}</em>`;
      case "underline": return `<u>${current}</u>`;
      case "strike": return `<s>${current}</s>`;
      case "code": return `<code>${current}</code>`;
      case "superscript": return `<sup>${current}</sup>`;
      case "subscript": return `<sub>${current}</sub>`;
      case "link": {
        const href = escapeAttribute(safeHref(readString(attrs.href)));
        const target = readTarget(attrs.target);
        return `<a href="${href}" target="${target}">${current}</a>`;
      }
      case "textStyle": {
        const styles: string[] = [];
        const color = safeColor(attrs.color, "");
        const backgroundColor = safeColor(attrs.backgroundColor, "");
        const fontFamily = safeFontFamily(attrs.fontFamily, "");
        const fontSize = readTrimmedString(attrs.fontSize);
        if (color) styles.push(`color:${color}`);
        if (backgroundColor) styles.push(`background-color:${backgroundColor}`);
        if (fontFamily) styles.push(`font-family:${fontFamily}`);
        if (/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/.test(fontSize)) styles.push(`font-size:${fontSize}`);
        return styles.length > 0 ? `<span style="${styles.join(";")}">${current}</span>` : current;
      }
      case "highlight": {
        const color = safeColor(attrs.color, "#fff59d");
        return `<mark style="background-color:${color}">${current}</mark>`;
      }
      default: return current;
    }
  }, value);
}

function renderRichNode(value: unknown, inline = false): string {
  if (Array.isArray(value)) return value.map((node) => renderRichNode(node, inline)).join("");
  if (!isRecord(value)) return "";
  const type = readTrimmedString(value.type);
  if (type === "dynamicToken") {
    const attrs = isRecord(value.attrs) ? value.attrs : {};
    const key = normalizeTokenKey(attrs.key);
    // Dynamic values remain the exact {{dts_*}} delivery contract, while
    // author-applied inline marks (notably highlight/link/emphasis) can span
    // through the atomic token just like neighboring text.
    return key ? renderTextMarks(`{{${key}}}`, value.marks) : "";
  }
  if (type === "text") return renderTextMarks(escapeHtml(readString(value.text)), value.marks);
  const children = Array.isArray(value.content)
    ? value.content.map((node) => renderRichNode(node, inline)).join("")
    : "";
  switch (type) {
    case "doc": return children;
    case "paragraph": return inline ? children : `<p style="margin:0 0 12px 0;">${children || "<br />"}</p>`;
    case "heading": {
      if (inline) return children;
      const attrs = isRecord(value.attrs) ? value.attrs : {};
      const level = Math.round(readNumber(attrs.level, 2, 1, 6));
      return `<h${level} style="margin:0 0 12px 0;">${children || "<br />"}</h${level}>`;
    }
    case "hardBreak": return "<br />";
    case "bulletList": return `<ul>${children}</ul>`;
    case "orderedList": {
      const attrs = isRecord(value.attrs) ? value.attrs : {};
      const start = Math.round(readNumber(attrs.start, 1, 1, 9999));
      return `<ol${start === 1 ? "" : ` start="${start}"`}>${children}</ol>`;
    }
    case "listItem": return `<li>${children}</li>`;
    case "blockquote": return `<blockquote style="margin:0 0 12px 16px;padding-left:12px;border-left:3px solid #d1d1d1;">${children}</blockquote>`;
    case "codeBlock": return `<pre><code>${children}</code></pre>`;
    case "horizontalRule": return '<hr style="border:0;border-top:1px solid #d1d1d1;" />';
    case "image": {
      const attrs = isRecord(value.attrs) ? value.attrs : {};
      const src = escapeAttribute(safeImageSource(readString(attrs.src)));
      const alt = escapeAttribute(readString(attrs.alt));
      return src ? `<img src="${src}" alt="${alt}" style="max-width:100%;height:auto;" />` : "";
    }
    default: return children;
  }
}

export function renderRichTextDocument(document: RichTextDocument, inline = false): string {
  return renderRichNode(document, inline);
}

function spacingStyle(value: EmailSpacing): string {
  return `${value.top}px ${value.right}px ${value.bottom}px ${value.left}px`;
}

function richFallback(value: string | undefined, document: RichTextDocument, inline = false): string {
  return value ? sanitizeEmailHtmlFragment(value) : renderRichTextDocument(document, inline);
}

function renderBlock(block: EmailBlock): string {
  const cellStart = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding:${spacingStyle(block.padding)};">`;
  const cellEnd = "</td></tr></table>";
  switch (block.type) {
    case "paragraph":
      return `${cellStart}<div style="margin:0;color:${block.color};font-size:${block.fontSize}px;line-height:${block.lineHeight};text-align:${block.align};">${richFallback(block.htmlFallback, block.content)}</div>${cellEnd}`;
    case "heading":
      return `${cellStart}<div style="margin:0;color:${block.color};font-size:${block.fontSize}px;line-height:${block.lineHeight};text-align:${block.align};">${richFallback(block.htmlFallback, block.content)}</div>${cellEnd}`;
    case "button": {
      const label = richFallback(block.htmlFallback, block.label, true) || "Button";
      const href = escapeAttribute(safeHref(block.href) || "#");
      return `${cellStart}<div style="text-align:${block.align};"><a href="${href}" target="${block.target}" style="background-color:${block.backgroundColor};border:${block.borderWidth}px solid ${block.borderColor};border-radius:${block.borderRadius}px;color:${block.color};display:inline-block;font-size:${block.fontSize}px;font-weight:600;line-height:1.2;padding:${block.verticalPadding}px ${block.horizontalPadding}px;text-decoration:none;">${label}</a></div>${cellEnd}`;
    }
    case "image": {
      const source = safeImageSource(block.src);
      if (!source) return "";
      const image = `<img src="${escapeAttribute(source)}" alt="${escapeAttribute(block.alt)}" width="${block.width}" style="border:0;display:inline-block;height:auto;max-width:100%;width:${block.width}px;" />`;
      const linked = block.href
        ? `<a href="${escapeAttribute(safeHref(block.href))}" target="${block.target}">${image}</a>`
        : image;
      return `${cellStart}<div style="text-align:${block.align};">${linked}</div>${cellEnd}`;
    }
    case "divider":
      return `${cellStart}<table role="presentation" width="${block.width}%" align="${block.align}" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-top:${block.thickness}px ${block.style} ${block.color};font-size:0;line-height:0;">&nbsp;</td></tr></table>${cellEnd}`;
    case "spacer":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td height="${block.height}" style="font-size:0;line-height:${block.height}px;padding:${spacingStyle(block.padding)};">&nbsp;</td></tr></table>`;
    case "html":
      return `${cellStart}${sanitizeEmailHtmlFragment(block.html)}${cellEnd}`;
  }
}

function renderRow(row: EmailRow, settings: EmailDesignSettings): string {
  const columns = row.columns.map((column) => {
    const background = column.backgroundColor ? `background-color:${column.backgroundColor};` : "";
    const blocks = column.blocks.map(renderBlock).join("");
    return `<td class="landen-email-column" width="${column.width.toFixed(4)}%" valign="${column.verticalAlign}" style="${background}padding:${spacingStyle(column.padding)};vertical-align:${column.verticalAlign};width:${column.width.toFixed(4)}%;">${blocks}</td>`;
  }).join("");
  const outerBackground = row.backgroundColor || settings.backgroundColor;
  const contentBackground = row.contentBackgroundColor || settings.contentBackgroundColor;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${outerBackground};"><tr><td align="center" style="padding:${spacingStyle(row.padding)};"><table class="landen-email-container" role="presentation" width="${settings.contentWidth}" cellspacing="0" cellpadding="0" border="0" style="background-color:${contentBackground};border-collapse:collapse;width:${settings.contentWidth}px;"><tr>${columns}</tr></table></td></tr></table>`;
}

/** Deterministic responsive, table-based delivery HTML. Dynamic tokens are never evaluated or renamed. */
export function renderEmailHtml(value: LandenEmailDesign): string {
  const design = normalizeLandenEmailDesign(value);
  const preheader = design.settings.preheaderText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;mso-hide:all;">${escapeHtml(design.settings.preheaderText)}</div>`
    : "";
  const rows = design.rows.map((row) => renderRow(row, design.settings)).join("");
  return [
    "<!doctype html>",
    `<html lang="${escapeAttribute(design.settings.language)}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="x-apple-disable-message-reformatting">',
    "<style>",
    "table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0}img{border:0;line-height:100%;outline:none;text-decoration:none}@media only screen and (max-width:620px){.landen-email-container{width:100%!important}.landen-email-column{display:block!important;width:100%!important}}",
    "</style>",
    "</head>",
    `<body style="margin:0;padding:0;background-color:${design.settings.backgroundColor};color:${design.settings.textColor};font-family:${escapeAttribute(design.settings.fontFamily)};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">`,
    preheader,
    rows,
    "</body>",
    "</html>",
  ].join("");
}
