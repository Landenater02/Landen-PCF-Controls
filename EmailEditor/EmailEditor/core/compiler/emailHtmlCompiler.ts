import {
  EmailBlock,
  EmailDesignSettings,
  EmailRow,
  EmailSpacing,
  LandenEmailDesign,
  RichTextDocument,
} from "../ast/types";
import { normalizeLandenEmailDesign } from "../ast/normalizer";
import { escapeAttribute, escapeHtml, sanitizeEmailHtmlFragment } from "./sanitize";
import { isRecord, extractValidTokenKey, readNumber, readString, readTrimmedString } from "../ast/factory";
import { normalizeTokenKey } from "../tokens/tokenContracts";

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
        const target = attrs.target === "_self" ? "_self" : "_blank";
        return `<a href="${href}" target="${target}">${current}</a>`;
      }
      case "textStyle": {
        const styles: string[] = [];
        const color = readTrimmedString(attrs.color);
        const backgroundColor = readTrimmedString(attrs.backgroundColor);
        const fontFamily = readTrimmedString(attrs.fontFamily);
        const fontSize = readTrimmedString(attrs.fontSize);
        if (color) styles.push(`color:${color}`);
        if (backgroundColor) styles.push(`background-color:${backgroundColor}`);
        if (fontFamily) styles.push(`font-family:${fontFamily}`);
        if (/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/.test(fontSize)) styles.push(`font-size:${fontSize}`);
        return styles.length > 0 ? `<span style="${styles.join(";")}">${current}</span>` : current;
      }
      case "highlight": {
        const color = readTrimmedString(attrs.color) || "#fff59d";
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
    const key = normalizeTokenKey(readString(attrs.key));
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
      return `${cellStart}<table role="presentation" width="100%" align="center" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-top:${block.thickness}px ${block.style} ${block.color};font-size:0;line-height:0;">&nbsp;</td></tr></table>${cellEnd}`;
    case "spacer":
      return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td height="${block.height}" style="font-size:0;line-height:${block.height}px;padding:${spacingStyle(block.padding)};">&nbsp;</td></tr></table>`;
    case "html":
      return `${cellStart}${sanitizeEmailHtmlFragment(block.html)}${cellEnd}`;
  }
}

function renderRow(row: EmailRow, settings: EmailDesignSettings): string {
  const columns = row.columns.map((column) => {
    const blocks = column.blocks.map(renderBlock).join("");
    return `<td class="landen-email-column" width="${column.width.toFixed(4)}%" valign="${column.verticalAlign}" style="padding:${spacingStyle(column.padding)};vertical-align:${column.verticalAlign};width:${column.width.toFixed(4)}%;">${blocks}</td>`;
  }).join("");
  const outerBackground = row.backgroundColor || settings.backgroundColor;
  const contentBackground = settings.contentBackgroundColor;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${outerBackground};"><tr><td align="center" style="padding:${spacingStyle(row.padding)};"><table class="landen-email-container" role="presentation" width="${settings.contentWidth}" cellspacing="0" cellpadding="0" border="0" style="background-color:${contentBackground};border-collapse:collapse;width:${settings.contentWidth}px;"><tr>${columns}</tr></table></td></tr></table>`;
}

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
