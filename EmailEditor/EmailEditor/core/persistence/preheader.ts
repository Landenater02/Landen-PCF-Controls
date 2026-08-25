import { escapeHtml } from "../compiler/sanitize";

const PREHEADER_PATTERN = /\s*<!--\s*LANDEN_PREHEADER_START\s*-->[\s\S]*?<!--\s*LANDEN_PREHEADER_END\s*-->\s*/i;

export function injectPreheader(html: string, preheaderText?: string): string {
  const clean = html.replace(PREHEADER_PATTERN, "");
  const value = (preheaderText || "").trim();
  if (!value) return clean;
  const block = `<!-- LANDEN_PREHEADER_START --><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;mso-hide:all;">${escapeHtml(value)}</div><!-- LANDEN_PREHEADER_END -->`;
  const bodyMatch = /<body[^>]*>/i.exec(clean);
  if (!bodyMatch) return `${block}${clean}`;
  const index = bodyMatch.index + bodyMatch[0].length;
  return `${clean.slice(0, index)}${block}${clean.slice(index)}`;
}
