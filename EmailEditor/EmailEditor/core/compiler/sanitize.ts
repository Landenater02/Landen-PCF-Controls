import { EmailDynamicDefinitionLike } from "../ast/types";

/**
 * HTML sanitization and string escaping utilities.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

export function sanitizeEmailHtmlFragment(markup: string): string {
  return markup
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "")
    .replace(/href\s*=\s*(['"])javascript:[\s\S]*?\1/gi, 'href="#"')
    .replace(/src\s*=\s*(['"])javascript:[\s\S]*?\1/gi, 'src=""')
    .trim();
}

export function encodeSvgDataUrl(svg: string): string {
  const utf8 = encodeURIComponent(svg).replace(
    /%([0-9A-F]{2})/g,
    (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return `data:image/svg+xml;base64,${btoa(utf8)}`;
}

export function dynamicImagePlaceholderUrl(definition: EmailDynamicDefinitionLike): string {
  const configured = definition.image?.placeholderUrl?.trim();
  if (configured && /^https?:\/\//i.test(configured)) return configured;
  const label = encodeURIComponent(`${definition.displayName || "Dynamic image"} (dynamic image)`);
  return `https://placehold.co/720x300/e8f3fc/0f548c.png?text=${label}`;
}
