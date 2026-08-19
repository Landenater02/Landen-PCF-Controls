import {
  DynamicContentDefinition,
  DynamicImageSourceFormat,
  EmailDesign,
  EmailEditorState,
  ParsedEmailDocument,
  StoredEmailDesign,
} from "./types";

export const STATE_MARKER = "LANDEN_EMAIL_EDITOR_STATE_V1";

const PREHEADER_PATTERN = /\s*<!--\s*LANDEN_PREHEADER_START\s*-->[\s\S]*?<!--\s*LANDEN_PREHEADER_END\s*-->\s*/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function injectPreheader(html: string, preheaderText: string): string {
  const clean = html.replace(PREHEADER_PATTERN, "");
  const value = preheaderText.trim();
  if (!value) return clean;
  const block = `<!-- LANDEN_PREHEADER_START --><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;mso-hide:all;">${escapeHtml(value)}</div><!-- LANDEN_PREHEADER_END -->`;
  const bodyMatch = /<body[^>]*>/i.exec(clean);
  if (!bodyMatch) return `${block}${clean}`;
  const index = bodyMatch.index + bodyMatch[0].length;
  return `${clean.slice(0, index)}${block}${clean.slice(index)}`;
}

const BODY_MARKER_PREFIX = "LANDEN_DYNAMIC_VALUE:";

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function encodeSvgDataUrl(svg: string): string {
  const utf8 = encodeURIComponent(svg).replace(
    /%([0-9A-F]{2})/g,
    (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return `data:image/svg+xml;base64,${btoa(utf8)}`;
}

function legacyDynamicImageDataUrl(definition: DynamicContentDefinition): string {
  const label = escapeHtml(definition.displayName || "Dynamic image");
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="300" viewBox="0 0 720 300">',
    '<rect width="720" height="300" rx="18" fill="#f3f6f9"/>',
    '<rect x="1" y="1" width="718" height="298" rx="17" fill="none" stroke="#c7d1dc"/>',
    '<circle cx="92" cy="150" r="42" fill="#e8f3fc"/>',
    '<path d="M70 166l22-24 18 18 19-23 27 34H70z" fill="#0f6cbd" opacity=".9"/>',
    '<circle cx="108" cy="127" r="8" fill="#0f6cbd"/>',
    `<text x="164" y="143" font-family="Segoe UI,Arial,sans-serif" font-size="24" font-weight="600" fill="#1f1f1f">${label}</text>`,
    '<text x="164" y="177" font-family="Segoe UI,Arial,sans-serif" font-size="17" fill="#666">Dynamic image — resolved when the email is sent</text>',
    '</svg>',
  ].join('');
  return encodeSvgDataUrl(svg);
}

/** Friendly preview used inside Unlayer for a dynamic image. The actual backend
 * token is never shown to the author and is substituted only in exported HTML.
 * Unlayer's image-library callback rejects inline SVG data URLs in current
 * builds, so generated previews use an ordinary HTTPS image URL. */
export function dynamicImagePlaceholderUrl(definition: DynamicContentDefinition): string {
  const configured = definition.image?.placeholderUrl?.trim();
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  const label = encodeURIComponent(`${definition.displayName || "Dynamic image"} (dynamic image)`);
  return `https://placehold.co/720x300/e8f3fc/0f548c.png?text=${label}`;
}

export function imageRuntimeSource(definition: DynamicContentDefinition): string {
  const token = tokenFor(definition.key);
  const format: DynamicImageSourceFormat = definition.image?.sourceFormat || "auto";
  if (format === "base64") {
    const mimeType = definition.image?.mimeType?.trim() || "image/png";
    return `data:${mimeType};base64,${token}`;
  }
  return token;
}

const INVISIBLE_KEY_START = "\u2063";
const INVISIBLE_KEY_ZERO = "\u200B";
const INVISIBLE_KEY_ONE = "\u200C";

function encodeInvisibleDynamicKey(key: string): string {
  const bits = Array.from(key).map((character) =>
    character.charCodeAt(0).toString(2).padStart(8, "0"),
  ).join("");
  return `${INVISIBLE_KEY_START}${bits.replace(/0/g, INVISIBLE_KEY_ZERO).replace(/1/g, INVISIBLE_KEY_ONE)}${INVISIBLE_KEY_START}`;
}

function decodeInvisibleDynamicKey(value: string): string | undefined {
  const bits = Array.from(value).map((character) =>
    character === INVISIBLE_KEY_ZERO ? "0" : character === INVISIBLE_KEY_ONE ? "1" : "",
  ).join("");
  if (!bits || bits.length % 8 !== 0) return undefined;
  let result = "";
  for (let index = 0; index < bits.length; index += 8) {
    result += String.fromCharCode(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return result || undefined;
}

/** Friendly plain-text representation for generic Unlayer property editors and
 * raw HTML. The stable runtime identity is encoded only in zero-width characters
 * so authors see the friendly label and renaming a value does not corrupt saved
 * generic-field drops. */
export function friendlyDynamicValueText(definition: DynamicContentDefinition): string {
  // Plain-text fallback for editors that ignore text/html on drag/drop. Keep the
  // stable key in zero-width metadata, but never show bracket-style authoring
  // markers such as [[Account Name]] / ⟦Account Name⟧ to the author.
  return `${definition.displayName}${encodeInvisibleDynamicKey(definition.key)}`;
}

/** Rich drag representation for an image value. The author sees the generated
 * placeholder artwork; export converts that source to the runtime resolver value. */
export function friendlyDynamicImageMarkup(definition: DynamicContentDefinition): string {
  const src = escapeAttribute(dynamicImagePlaceholderUrl(definition));
  const label = escapeAttribute(definition.displayName || "Dynamic image");
  return `<img src="${src}" alt="${label}" style="max-width:100%;height:auto;" />`;
}

/** Converts friendly text markers dropped into generic Unlayer fields (link URL,
 * raw HTML, button properties, etc.) into hidden delivery-layer placeholders.
 * Display names are required to be unique by the configuration UI. */
export function collapseFriendlyDynamicTextMarkers(
  html: string,
  definitions: DynamicContentDefinition[],
): string {
  let result = html;

  definitions.forEach((definition) => {
    const runtime = definition.kind === "image"
      ? imageRuntimeSource(definition)
      : tokenFor(definition.key);

    // Current plain-text fallback: visible friendly label + invisible stable key.
    const currentMarker = friendlyDynamicValueText(definition);
    result = result.split(currentMarker).join(runtime);
    result = result.split(escapeHtml(currentMarker)).join(runtime);

    // Backward compatibility for previous builds that exposed bracket markers.
    const legacyMarker = `⟦${definition.displayName}⟧${encodeInvisibleDynamicKey(definition.key)}`;
    const legacyVisible = `⟦${definition.displayName}⟧`;
    result = result.split(legacyMarker).join(runtime);
    result = result.split(escapeHtml(legacyMarker)).join(runtime);
    result = result.split(legacyVisible).join(runtime);
    result = result.split(escapeHtml(legacyVisible)).join(runtime);
  });

  return result;
}

export function collapseDynamicImagePlaceholders(
  html: string,
  definitions: DynamicContentDefinition[],
): string {
  let result = html;
  definitions
    .filter((definition) => definition.kind === "image")
    .forEach((definition) => {
      const runtimeSource = imageRuntimeSource(definition);
      const placeholders = new Set([
        dynamicImagePlaceholderUrl(definition),
        definition.image?.placeholderUrl,
        legacyDynamicImageDataUrl(definition),
      ].filter((value): value is string => Boolean(value)));
      placeholders.forEach((placeholder) => {
        result = result.split(placeholder).join(runtimeSource);
        // Unlayer HTML-encodes query strings and can encode data URLs in
        // attributes. Decode only the exact preview sources we own.
        result = result.split(escapeHtml(placeholder)).join(runtimeSource);
      });
    });
  return result;
}

const INLINE_DYNAMIC_PILL_STYLE = [
  "background-color:#e8f3fc",
  "border:1px solid #b7d7f0",
  "border-radius:12px",
  "color:#0f548c",
  "cursor:grab",
  "display:inline-block",
  "font-size:11px",
  "font-weight:600",
  "line-height:18px",
  "margin:0 2px",
  "max-width:240px",
  "overflow:hidden",
  "padding:0 7px",
  "text-overflow:ellipsis",
  "vertical-align:middle",
  "white-space:nowrap",
].join(";");

/** Native Unlayer Smart Merge Tag markup used only in the authoring design.
 * Unlayer renders this as a non-editable pill even when the account has no
 * Smart Merge Tags entitlement. Save/export always collapses it back to the
 * unchanged {{dts_*}} runtime value. */
export function friendlyDynamicValueMarkup(
  definition: DynamicContentDefinition,
  tool = "text",
): string {
  const runtime = escapeAttribute(tokenFor(definition.key));
  const label = escapeAttribute(definition.displayName);
  const sample = escapeAttribute(definition.defaultValue || definition.displayName);
  return [
    `<code class="mceNonEditable" style="${INLINE_DYNAMIC_PILL_STYLE}" data-tool="${escapeAttribute(tool)}" `,
    `title="${runtime}" data-merge-tag-sample="${sample}" `,
    `data-type="merge-tag" data-merge-tag-value="${runtime}" `,
    `data-merge-tag-name="${label}" data-merge-tag-label="${label}"></code>`,
  ].join("");
}

export function collapseFriendlyDynamicValues(html: string): string {
  if (!html || (
    html.indexOf("data-landen-dynamic-value") < 0
    && html.indexOf("landen-dynamic-pill--") < 0
    && html.indexOf(BODY_MARKER_PREFIX) < 0
    && html.indexOf("data-merge-tag-value") < 0
  )) return html;

  // Unlayer's own Smart Merge Tag node. This is the authoring pill used by
  // current builds and must never leak into the stored/output HTML.
  const nativeMergeTagPattern = /<(code|span)\b[^>]*data-type=["']merge-tag["'][^>]*>[\s\S]*?<\/\1>/gi;
  let result = html.replace(nativeMergeTagPattern, (markup: string) => {
    const value = /data-merge-tag-value=["']\{\{([a-z][a-z0-9_]*)\}\}["']/i.exec(markup);
    return value ? tokenFor(value[1]) : markup;
  });

  // Prefer the explicit data attribute.
  const attributePattern = /<span\b[^>]*data-landen-dynamic-value=["']([a-z][a-z0-9_]*)["'][^>]*>[\s\S]*?<\/span>/gi;
  result = result.replace(attributePattern, (_match, key: string) => tokenFor(key));

  // TinyMCE can strip data-* attributes in some configurations but normally
  // preserves classes. Encode the key in a class as an independent fallback.
  const classPattern = /<span\b[^>]*class=["'][^"']*\blanden-dynamic-pill--([a-z][a-z0-9_]*)\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi;
  result = result.replace(classPattern, (_match, key: string) => tokenFor(key));

  // Backwards-compatible fallback for pills created by older builds that only
  // carried the marker comment.
  const markerPattern = /<span\b[^>]*>[\s\S]*?<!--LANDEN_DYNAMIC_VALUE:([a-z][a-z0-9_]*)-->[\s\S]*?<\/span>/gi;
  result = result.replace(markerPattern, (_match, key: string) => tokenFor(key));
  return result;
}


const STATE_PATTERN = new RegExp(
  `\\s*<!--\\s*${STATE_MARKER}:([A-Za-z0-9+/=]+)\\s*-->\\s*$`,
);
const VALID_TOKEN_KEY = /^[a-z][a-z0-9_]*$/;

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

function makeId(key: string, index: number): string {
  return `${key}-${index}`;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeTokenKey(value: string): string {
  return value
    .replace(/^{{\s*/, "")
    .replace(/\s*}}$/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");
}

export function suggestTokenKey(displayName: string): string {
  const normalized = normalizeTokenKey(displayName).replace(/^dts_/, "");
  return `dts_${normalized || "field_name"}`;
}

export function isValidTokenKey(key: string): boolean {
  return VALID_TOKEN_KEY.test(key);
}

export function tokenFor(key: string): string {
  return `{{${key}}}`;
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
    id: readString(candidate.id) || makeId(key, index),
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

function mergeDefinitions(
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

const actualLegacyPillPattern = /<span\b[^>]*(?:data-landen-dynamic-value=["']([a-z][a-z0-9_]*)["']|class=["'][^"']*\blanden-dynamic-pill--([a-z][a-z0-9_]*)\b[^"']*["'])[^>]*>[\s\S]*?<\/span>/gi;
const escapedLegacyPillPattern = /&lt;span\b[\s\S]*?(?:data-landen-dynamic-value=(?:&quot;|&#34;|["'])([a-z][a-z0-9_]*)(?:&quot;|&#34;|["'])|landen-dynamic-pill--([a-z][a-z0-9_]*))[\s\S]*?&lt;\/span&gt;/gi;
const dynamicStringKeys = new Set(["text", "textJson", "html", "href", "url"]);

function normalizeAuthoringStringToTokens(
  input: string,
  definitions: DynamicContentDefinition[],
): string {
  let next = collapseFriendlyDynamicValues(input)
    .replace(actualLegacyPillPattern, (_match, dataKey: string, classKey: string) => tokenFor(dataKey || classKey))
    .replace(escapedLegacyPillPattern, (_match, dataKey: string, classKey: string) => tokenFor(dataKey || classKey));

  definitions.forEach((definition) => {
    const runtime = tokenFor(definition.key);
    const friendlyMarker = friendlyDynamicValueText(definition);
    next = next.split(friendlyMarker).join(runtime);

    // Backward compatibility with pre-1.9.8 authoring markers.
    const legacyMarker = `⟦${definition.displayName}⟧${encodeInvisibleDynamicKey(definition.key)}`;
    const legacyVisibleMarker = `⟦${definition.displayName}⟧`;
    next = next.split(legacyMarker).join(runtime);
    next = next.split(legacyVisibleMarker).join(runtime);
  });
  return next;
}

type LexicalNodeRecord = Record<string, unknown> & {
  children?: unknown[];
  detail?: unknown;
  format?: unknown;
  mode?: unknown;
  properties?: unknown;
  style?: unknown;
  text?: unknown;
  type?: unknown;
  version?: unknown;
};

function asLexicalNode(value: unknown): LexicalNodeRecord | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as LexicalNodeRecord
    : undefined;
}

function buildLexicalMergeTagNode(
  definition: DynamicContentDefinition,
  source?: LexicalNodeRecord,
): LexicalNodeRecord {
  const existingProperties = source?.properties && typeof source.properties === "object"
    ? source.properties as Record<string, unknown>
    : {};
  return {
    detail: typeof source?.detail === "number" ? source.detail : 0,
    format: typeof source?.format === "number" ? source.format : 0,
    // Token mode makes the merge tag atomic in Lexical: one Backspace/Delete
    // removes the whole value instead of editing its friendly label as text.
    mode: "token",
    style: INLINE_DYNAMIC_PILL_STYLE,
    // Lexical exports this text value into the final HTML. The invisible key
    // lets collapseFriendlyDynamicTextMarkers restore the runtime token while
    // the author sees only the friendly display name.
    text: friendlyDynamicValueText(definition),
    properties: {
      ...existingProperties,
      name: definition.displayName,
      value: tokenFor(definition.key),
      sample: definition.defaultValue || definition.displayName,
    },
    type: "merge_tag",
    version: 1,
  };
}

function mapLexicalChildren(
  node: unknown,
  mapChild: (child: LexicalNodeRecord) => LexicalNodeRecord[],
): void {
  const record = asLexicalNode(node);
  if (!record) return;
  if (!Array.isArray(record.children)) {
    Object.values(record).forEach((value) => mapLexicalChildren(value, mapChild));
    return;
  }
  const nextChildren: LexicalNodeRecord[] = [];
  record.children.forEach((child) => {
    const childRecord = asLexicalNode(child);
    if (!childRecord) return;
    mapChild(childRecord).forEach((mapped) => {
      mapLexicalChildren(mapped, mapChild);
      nextChildren.push(mapped);
    });
  });
  record.children = nextChildren;
}

function collapseLexicalDynamicValues(
  textJson: string,
  definitions: DynamicContentDefinition[],
): string {
  try {
    const parsed = JSON.parse(textJson) as unknown;
    mapLexicalChildren(parsed, (child) => {
      if (child.type !== "merge_tag") return [child];
      const properties = child.properties && typeof child.properties === "object"
        ? child.properties as Record<string, unknown>
        : {};
      const rawValue = typeof properties.value === "string"
        ? properties.value
        : normalizeAuthoringStringToTokens(typeof child.text === "string" ? child.text : "", definitions);
      const match = /^\{\{([a-z][a-z0-9_]*)\}\}$/i.exec(rawValue);
      if (!match) return [child];
      const replacement: LexicalNodeRecord = {
        ...child,
        mode: "normal",
        style: "",
        text: tokenFor(match[1]),
        type: "extended-text",
        version: 1,
      };
      delete replacement.properties;
      return [replacement];
    });
    return JSON.stringify(parsed);
  } catch {
    return textJson;
  }
}

function expandLexicalRuntimeTokens(
  textJson: string,
  definitions: DynamicContentDefinition[],
): string {
  try {
    const parsed = JSON.parse(textJson) as unknown;
    const byKey = new Map(
      definitions
        .filter((definition) => definition.kind !== "image")
        .map((definition) => [definition.key.toLowerCase(), definition]),
    );
    mapLexicalChildren(parsed, (child) => {
      if (child.type === "merge_tag") {
        const properties = child.properties && typeof child.properties === "object"
          ? child.properties as Record<string, unknown>
          : {};
        const match = typeof properties.value === "string"
          ? /^\{\{([a-z][a-z0-9_]*)\}\}$/i.exec(properties.value)
          : undefined;
        const definition = match ? byKey.get(match[1].toLowerCase()) : undefined;
        return definition ? [buildLexicalMergeTagNode(definition, child)] : [child];
      }
      if (typeof child.text !== "string") return [child];
      // Lexical can occasionally flatten a merge_tag node back into its visible
      // text while editing immediately next to it. The invisible stable key in
      // that text lets us recover the canonical token and rebuild the pill.
      const normalizedText = normalizeAuthoringStringToTokens(child.text, definitions);
      if (normalizedText.indexOf("{{") < 0) return [child];
      const normalizedChild = normalizedText === child.text ? child : { ...child, text: normalizedText };

      const tokenPattern = /\{\{([a-z][a-z0-9_]*)\}\}/gi;
      const fragments: LexicalNodeRecord[] = [];
      let cursor = 0;
      let match: RegExpExecArray | null;
      while ((match = tokenPattern.exec(normalizedText)) !== null) {
        const definition = byKey.get(match[1].toLowerCase());
        if (!definition) continue;
        if (match.index > cursor) fragments.push({ ...normalizedChild, text: normalizedText.slice(cursor, match.index) });
        fragments.push(buildLexicalMergeTagNode(definition, normalizedChild));
        cursor = match.index + match[0].length;
      }
      if (fragments.length === 0) return [child];
      if (cursor < normalizedText.length) fragments.push({ ...normalizedChild, text: normalizedText.slice(cursor) });
      return fragments;
    });
    return JSON.stringify(parsed);
  } catch {
    return textJson;
  }
}

function lexicalTextNeedsDynamicNormalization(
  textJson: string,
  definitions: DynamicContentDefinition[],
): boolean {
  try {
    const parsed = JSON.parse(textJson) as unknown;
    let needsNormalization = false;
    const inspect = (node: unknown): void => {
      if (needsNormalization) return;
      if (Array.isArray(node)) {
        node.forEach(inspect);
        return;
      }
      const record = asLexicalNode(node);
      if (!record) return;
      if (record.type !== "merge_tag" && typeof record.text === "string") {
        const normalized = normalizeAuthoringStringToTokens(record.text, definitions);
        if (normalized !== record.text || definitions.some((definition) => (
          definition.kind !== "image" && normalized.includes(tokenFor(definition.key))
        ))) {
          needsNormalization = true;
          return;
        }
      }
      Object.values(record).forEach((value) => {
        if (value && typeof value === "object") inspect(value);
      });
    };
    inspect(parsed);
    return needsNormalization;
  } catch {
    return false;
  }
}

function richTextNeedsDynamicNormalization(
  html: string,
  definitions: DynamicContentDefinition[],
): boolean {
  // Ignore tokens stored inside an existing native merge-tag node. Rebuilding
  // those nodes on every ordinary keystroke is what closed Unlayer's editors.
  const withoutPills = html.replace(
    /<(code|span)\b[^>]*data-type=["']merge-tag["'][^>]*>[\s\S]*?<\/\1>/gi,
    "",
  );
  return withoutPills.split(/(<[^>]*>)/g).some((part) => {
    if (!part || part.startsWith("<")) return false;
    const normalized = normalizeAuthoringStringToTokens(part, definitions);
    return normalized !== part || definitions.some((definition) => (
      definition.kind !== "image" && normalized.includes(tokenFor(definition.key))
    ));
  });
}

/** True only when a live Unlayer content item contains a raw/fallback dynamic
 * value that still needs to become an authoring pill. Raw HTML deliberately
 * stays as literal {{dts_*}} source and must never trigger a design reload. */
export function contentNeedsDynamicNormalization(
  content: unknown,
  definitions: DynamicContentDefinition[],
): boolean {
  if (!content || typeof content !== "object") return false;
  const item = content as { type?: unknown; values?: unknown };
  if (item.type === "html" || !item.values || typeof item.values !== "object") return false;
  const values = item.values as Record<string, unknown>;
  if (typeof values.textJson === "string") {
    return lexicalTextNeedsDynamicNormalization(values.textJson, definitions);
  }
  return typeof values.text === "string"
    ? richTextNeedsDynamicNormalization(values.text, definitions)
    : false;
}

/** Counts semantic dynamic values in one content item. Existing authoring pill
 * markup is collapsed first so its repeated data attributes count as one value. */
export function countContentDynamicValues(
  content: unknown,
  definitions: DynamicContentDefinition[],
): number {
  if (!content || typeof content !== "object") return 0;
  const item = content as { type?: unknown; values?: unknown };
  if (item.type === "html" || !item.values || typeof item.values !== "object") return 0;
  const values = item.values as Record<string, unknown>;
  let runtime = "";
  if (typeof values.textJson === "string") {
    runtime = collapseLexicalDynamicValues(values.textJson, definitions);
  } else if (typeof values.text === "string") {
    runtime = normalizeAuthoringStringToTokens(values.text, definitions);
  }
  return definitions.reduce((total, definition) => {
    if (definition.kind === "image") return total;
    return total + runtime.split(tokenFor(definition.key)).length - 1;
  }, 0);
}

function lexicalTextJsonToClassicHtml(
  textJson: string,
  definitions: DynamicContentDefinition[],
): string {
  try {
    const parsed = JSON.parse(textJson) as unknown;
    const render = (node: unknown): string => {
      if (Array.isArray(node)) return node.map(render).join("");
      const record = asLexicalNode(node);
      if (!record) return "";
      if (record.type === "merge_tag") {
        const properties = record.properties && typeof record.properties === "object"
          ? record.properties as Record<string, unknown>
          : {};
        return typeof properties.value === "string" ? escapeHtml(properties.value) : "";
      }
      if (record.type === "linebreak") return "<br />";
      const children = Array.isArray(record.children)
        ? record.children.map(render).join("")
        : typeof record.text === "string"
          ? escapeHtml(normalizeAuthoringStringToTokens(record.text, definitions))
          : Object.values(record).map(render).join("");
      switch (record.type) {
        case "paragraph":
        case "extended-paragraph":
        case "heading-paragraph": return `<p>${children || "<br />"}</p>`;
        case "listitem": return `<li>${children}</li>`;
        case "list": return record.listType === "number"
          ? `<ol>${children}</ol>`
          : `<ul>${children}</ul>`;
        case "link": {
          const url = typeof record.url === "string" ? escapeAttribute(record.url) : "";
          return `<a href="${url}">${children}</a>`;
        }
        default: return children;
      }
    };
    return render(parsed) || "<p><br /></p>";
  } catch {
    return "<p><br /></p>";
  }
}

function unwrapParagraphDynamicSpans(
  html: string,
  definitions: DynamicContentDefinition[],
): string {
  let result = normalizeAuthoringStringToTokens(html, definitions);
  definitions.forEach((definition) => {
    if (definition.kind === "image") return;
    const token = tokenFor(definition.key);
    const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(
      new RegExp(`<span\\b[^>]*>\\s*${escapedToken}\\s*<\\/span>`, "gi"),
      token,
    );
  });
  return result;
}

/** Current entitlement-free Lexical Paragraph merge nodes are editable spans.
 * Convert persisted Paragraph blocks to Unlayer's classic Text tool, whose
 * TinyMCE non-editable merge-tag nodes match Heading's atomic behavior. */
function migrateParagraphsToClassicText(
  design: EmailDesign,
  definitions: DynamicContentDefinition[],
): EmailDesign {
  const copy = JSON.parse(JSON.stringify(design)) as EmailDesign;
  let migrated = false;
  const rows = [
    ...(copy.body.rows || []),
    ...(copy.body.headers || []),
    ...(copy.body.footers || []),
  ];
  rows.forEach((row) => row.columns.forEach((column) => column.contents.forEach((rawContent) => {
    const content = rawContent as unknown as { type?: string; values?: Record<string, unknown> };
    if (content.type !== "paragraph" || !content.values) return;
    const textJson = typeof content.values.textJson === "string" ? content.values.textJson : "";
    const generatedText = typeof content.values.text === "string" && content.values.text.trim()
      ? content.values.text
      : lexicalTextJsonToClassicHtml(textJson, definitions);
    content.type = "text";
    content.values.text = unwrapParagraphDynamicSpans(generatedText, definitions);
    delete content.values.textJson;
    const meta = content.values._meta;
    if (meta && typeof meta === "object") {
      const record = meta as Record<string, unknown>;
      if (typeof record.htmlID === "string") {
        record.htmlID = record.htmlID.replace("u_content_paragraph", "u_content_text");
      }
      if (typeof record.htmlClassNames === "string") {
        record.htmlClassNames = record.htmlClassNames.replace("u_content_paragraph", "u_content_text");
      }
    }
    migrated = true;
  })));
  if (migrated) {
    copy.counters.u_content_text = Math.max(
      copy.counters.u_content_text || 0,
      copy.counters.u_content_paragraph || 0,
    );
  }
  return copy;
}

function appendLexicalDynamicValue(
  textJson: string,
  definition: DynamicContentDefinition,
): { value: string; appended: boolean } {
  try {
    const parsed = JSON.parse(textJson) as unknown;
    const paragraphs: LexicalNodeRecord[] = [];
    const collect = (node: unknown): void => {
      const record = asLexicalNode(node);
      if (!record) return;
      if (
        Array.isArray(record.children)
        && ["paragraph", "extended-paragraph", "heading-paragraph"].includes(String(record.type || ""))
      ) paragraphs.push(record);
      Object.values(record).forEach((value) => {
        if (value && typeof value === "object") {
          if (Array.isArray(value)) value.forEach(collect);
          else collect(value);
        }
      });
    };
    collect(parsed);
    const paragraph = paragraphs[paragraphs.length - 1];
    if (!paragraph || !Array.isArray(paragraph.children)) return { value: textJson, appended: false };
    const last = asLexicalNode(paragraph.children[paragraph.children.length - 1]);
    const needsSpace = paragraph.children.length > 0
      && !(typeof last?.text === "string" && /\s$/.test(last.text));
    if (needsSpace) {
      paragraph.children.push({
        detail: 0,
        format: typeof last?.format === "number" ? last.format : 0,
        mode: "normal",
        style: "",
        text: " ",
        type: "extended-text",
        version: 1,
      });
    }
    paragraph.children.push(buildLexicalMergeTagNode(definition, last));
    return { value: JSON.stringify(parsed), appended: true };
  } catch {
    return { value: textJson, appended: false };
  }
}

function visitDynamicDesignStrings(
  node: unknown,
  transform: (value: string, key: string, tool: string) => string,
  inheritedTool = "text",
): void {
  if (Array.isArray(node)) {
    node.forEach((item) => visitDynamicDesignStrings(item, transform, inheritedTool));
    return;
  }
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const tool = typeof record.type === "string" ? record.type : inheritedTool;
  Object.entries(record).forEach(([key, value]) => {
    if (typeof value === "string" && dynamicStringKeys.has(key)) {
      record[key] = transform(value, key, tool);
      return;
    }
    visitDynamicDesignStrings(value, transform, tool);
  });
}

/** Converts all authoring-only merge-tag nodes and legacy markers back to the
 * stable runtime values stored in Dataverse and consumed by Power Automate. */
export function collapseAuthoringPillsForStorage(
  design: EmailDesign,
  definitions: DynamicContentDefinition[],
): EmailDesign {
  if (!design || typeof design !== "object") return design;
  const copy = JSON.parse(JSON.stringify(design)) as EmailDesign;
  visitDynamicDesignStrings(copy, (value, key) => (
    key === "textJson"
      ? collapseLexicalDynamicValues(value, definitions)
      : normalizeAuthoringStringToTokens(value, definitions)
  ));
  return copy;
}

function replaceTokensOutsideHtmlTags(
  input: string,
  definitions: DynamicContentDefinition[],
  tool: string,
): string {
  return input.split(/(<[^>]*>)/g).map((part) => {
    if (part.startsWith("<")) return part;
    let result = part;
    definitions
      .filter((definition) => definition.kind !== "image")
      .forEach((definition) => {
        result = result.split(tokenFor(definition.key)).join(friendlyDynamicValueMarkup(definition, tool));
      });
    return result;
  }).join("");
}

/** Builds the editor-only copy of the design. Rich-text values contain
 * Unlayer's native non-editable merge-tag nodes, while Raw HTML, links, and the
 * persisted design continue to contain the unchanged {{dts_*}} values. */
export function expandRuntimeTokensForAuthoring(
  design: EmailDesign,
  definitions: DynamicContentDefinition[],
): EmailDesign {
  const classicDesign = migrateParagraphsToClassicText(design, definitions);
  const copy = collapseAuthoringPillsForStorage(classicDesign, definitions);
  visitDynamicDesignStrings(copy, (value, key, tool) => (
    key === "textJson"
      ? expandLexicalRuntimeTokens(value, definitions)
      : key === "text" ? replaceTokensOutsideHtmlTags(value, definitions, tool) : value
  ));
  return copy;
}

export interface DynamicDesignInsertionResult {
  design: EmailDesign;
  inserted: boolean;
  targetId?: string;
}

type MutableContentItem = {
  id?: string;
  type?: string;
  values?: Record<string, unknown>;
};

function appendRichTextMarkup(current: string, markup: string): string {
  const closingParagraph = current.toLocaleLowerCase().lastIndexOf("</p>");
  if (closingParagraph >= 0) {
    const before = current.slice(0, closingParagraph);
    const visibleText = before.replace(/<[^>]*>/g, "").trim();
    return `${before}${visibleText ? " " : ""}${markup}${current.slice(closingParagraph)}`;
  }
  return `${current}${current.trim() ? " " : ""}${markup}`;
}

/** Inserts a personalized value into the most recently edited compatible
 * content item. When Unlayer does not expose a selected item, it falls back to
 * the last rich-text item in the design and finally to a new Text item. */
export function insertDynamicValueIntoDesign(
  design: EmailDesign,
  definition: DynamicContentDefinition,
  preferredContentId?: string,
): DynamicDesignInsertionResult {
  if (!design || typeof design !== "object") {
    return { design, inserted: false };
  }

  const copy = JSON.parse(JSON.stringify(design)) as EmailDesign;
  const rows = [
    ...(copy.body.rows || []),
    ...(copy.body.headers || []),
    ...(copy.body.footers || []),
  ];
  const contents: MutableContentItem[] = [];
  rows.forEach((row) => row.columns.forEach((column) => {
    column.contents.forEach((content) => contents.push(content as unknown as MutableContentItem));
  }));

  if (definition.kind === "image") {
    const isImage = (content: MutableContentItem): boolean => content.type === "image";
    let imageTarget = preferredContentId
      ? contents.find((content) => content.id === preferredContentId && isImage(content))
      : undefined;
    if (!imageTarget) imageTarget = [...contents].reverse().find(isImage);
    const previewUrl = dynamicImagePlaceholderUrl(definition);

    if (imageTarget?.values) {
      const currentSource = imageTarget.values.src && typeof imageTarget.values.src === "object"
        ? imageTarget.values.src as Record<string, unknown>
        : {};
      imageTarget.values.src = {
        ...currentSource,
        url: previewUrl,
        width: 720,
        height: 300,
        dynamic: true,
      };
      imageTarget.values.altText = definition.displayName;
      return { design: copy, inserted: true, targetId: imageTarget.id };
    }

    const lastRow = rows[rows.length - 1];
    const lastColumn = lastRow?.columns[lastRow.columns.length - 1];
    if (!lastColumn) return { design: copy, inserted: false };
    const nextCounter = (copy.counters.u_content_image || 0) + 1;
    copy.counters.u_content_image = nextCounter;
    const id = `landen_dynamic_image_${Date.now().toString(36)}`;
    const imageItem: MutableContentItem = {
      id,
      type: "image",
      values: {
        containerPadding: "10px",
        anchor: "",
        textAlign: "center",
        src: { url: previewUrl, width: 720, height: 300, dynamic: true },
        altText: definition.displayName,
        action: { name: "web", attrs: { href: "", target: "_blank" } },
        displayCondition: null,
        _meta: { htmlID: `u_content_image_${nextCounter}`, htmlClassNames: "u_content_image" },
        selectable: true,
        draggable: true,
        duplicatable: true,
        deletable: true,
        hideable: true,
        locked: false,
        _languages: {},
      },
    };
    lastColumn.contents.push(imageItem as never);
    return { design: copy, inserted: true, targetId: id };
  }

  const compatible = (content: MutableContentItem): boolean => (
    typeof content.values?.text === "string"
    || typeof content.values?.textJson === "string"
    || typeof content.values?.html === "string"
  );
  let target = preferredContentId
    ? contents.find((content) => content.id === preferredContentId && compatible(content))
    : undefined;
  if (!target) {
    target = [...contents].reverse().find((content) => (
      (typeof content.values?.text === "string" || typeof content.values?.textJson === "string")
      && content.type !== "html"
    ));
  }
  if (!target) target = [...contents].reverse().find(compatible);

  if (target?.values) {
    if (typeof target.values.text === "string") {
      target.values.text = appendRichTextMarkup(
        target.values.text,
        friendlyDynamicValueMarkup(definition, target.type || "text"),
      );
    } else if (typeof target.values.textJson === "string") {
      const appended = appendLexicalDynamicValue(target.values.textJson, definition);
      if (!appended.appended) return { design: copy, inserted: false };
      target.values.textJson = appended.value;
    } else if (typeof target.values.html === "string") {
      target.values.html = `${target.values.html}${target.values.html.trim() ? "\n" : ""}${tokenFor(definition.key)}`;
    }
    return { design: copy, inserted: true, targetId: target.id };
  }

  const lastRow = rows[rows.length - 1];
  const lastColumn = lastRow?.columns[lastRow.columns.length - 1];
  if (!lastColumn) return { design: copy, inserted: false };

  const nextCounter = (copy.counters.u_content_text || 0) + 1;
  copy.counters.u_content_text = nextCounter;
  const id = `landen_dynamic_text_${Date.now().toString(36)}`;
  const item: MutableContentItem = {
    id,
    type: "text",
    values: {
      containerPadding: "10px",
      anchor: "",
      fontSize: "14px",
      textAlign: "left",
      lineHeight: "140%",
      linkStyle: {
        inherit: true,
        linkColor: "#0000ee",
        linkHoverColor: "#0000ee",
        linkUnderline: true,
        linkHoverUnderline: true,
      },
      displayCondition: null,
      _meta: { htmlID: `u_content_text_${nextCounter}`, htmlClassNames: "u_content_text" },
      selectable: true,
      draggable: true,
      duplicatable: true,
      deletable: true,
      hideable: true,
      locked: false,
      text: `<p>${friendlyDynamicValueMarkup(definition)}</p>`,
      _languages: {},
    },
  };
  lastColumn.contents.push(item as never);
  return { design: copy, inserted: true, targetId: id };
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

export function buildMergeTags(
  definitions: DynamicContentDefinition[],
): Record<string, { name: string; value: string; sample: string }> {
  return definitions
    .filter((definition) => definition.kind !== "image")
    .reduce<Record<string, { name: string; value: string; sample: string }>>(
      (mergeTags, definition) => {
        const sample = definition.kind === "condition"
          ? (definition.condition?.whenTrue || definition.displayName)
          : definition.defaultValue || definition.displayName;
        mergeTags[definition.key] = {
          // `name` is what Smart Merge Tags show to the author as the pill label.
          name: definition.displayName,
          // `value` must stay the canonical runtime token. Unlayer stores this
          // value while visually rendering the human-readable smart tag.
          value: tokenFor(definition.key),
          sample,
        };
        return mergeTags;
      },
      {},
    );
}
