import { EmailBlockType } from "../ast/types";

export const EMAIL_BLOCK_MIME = "application/x-landen-email-block";

export interface PaletteBlockDrag {
  source: "palette";
  type: EmailBlockType;
}

export interface CanvasBlockDrag {
  source: "canvas";
  blockId: string;
  rowId: string;
  columnId: string;
  index: number;
  type?: EmailBlockType;
}

export type BlockDrag = PaletteBlockDrag | CanvasBlockDrag;

let activeBlockDrag: BlockDrag | undefined;

export function isEmailBlockType(value: unknown): value is EmailBlockType {
  return (
    value === "paragraph" ||
    value === "heading" ||
    value === "button" ||
    value === "image" ||
    value === "divider" ||
    value === "spacer" ||
    value === "html"
  );
}

export function writeBlockDrag(dataTransfer: DataTransfer, value: BlockDrag): void {
  try {
    dataTransfer.effectAllowed = value.source === "palette" ? "copy" : "move";
  } catch {
    // Browser default fallback
  }
  try {
    dataTransfer.setData(EMAIL_BLOCK_MIME, JSON.stringify(value));
  } catch {
    // Fallback to activeBlockDrag
  }
  try {
    dataTransfer.setData("text/plain", value.source === "palette" ? value.type : "Email content block");
  } catch {
    // Fallback
  }
}

export function blockDropEffect(dataTransfer: DataTransfer, drag?: BlockDrag): "copy" | "move" {
  if (drag) return drag.source === "palette" ? "copy" : "move";
  try {
    const allowed = String(dataTransfer.effectAllowed || "").toLocaleLowerCase();
    if (allowed === "copy" || allowed === "copylink") return "copy";
    if (allowed === "move" || allowed === "movelink") return "move";
    if (allowed.includes("copy") && !allowed.includes("move")) return "copy";
  } catch {
    // Default to move
  }
  return "move";
}

export function setBlockDragBadge(dataTransfer: DataTransfer, label: string): void {
  if (typeof document === "undefined" || !document.body) return;
  try {
    const badge = document.createElement("div");
    badge.textContent = label;
    badge.style.cssText = [
      "position:fixed",
      "left:-9999px",
      "top:-9999px",
      "z-index:2147483647",
      "padding:7px 10px",
      "border:1px solid #7fb2da",
      "border-radius:4px",
      "background:#ffffff",
      "color:#23465f",
      "font:600 12px Segoe UI,Arial,sans-serif",
      "box-shadow:0 4px 14px rgba(27,54,80,.16)",
      "white-space:nowrap",
    ].join(";");
    document.body.appendChild(badge);
    dataTransfer.setDragImage(badge, 14, 14);
    window.setTimeout(() => badge.remove(), 0);
  } catch {
    // Native drag image fallback
  }
}

export function hasBlockDrag(dataTransfer: DataTransfer): boolean {
  try {
    if (activeBlockDrag) return true;
    return Array.from(dataTransfer.types || []).some(
      (type) => String(type).toLocaleLowerCase() === EMAIL_BLOCK_MIME,
    );
  } catch {
    return Boolean(activeBlockDrag);
  }
}

export function readBlockDrag(dataTransfer: DataTransfer): BlockDrag | undefined {
  let raw = "";
  try {
    raw = dataTransfer.getData(EMAIL_BLOCK_MIME);
  } catch {
    return activeBlockDrag ? { ...activeBlockDrag } : undefined;
  }
  if (!raw) return activeBlockDrag ? { ...activeBlockDrag } : undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<BlockDrag>;
    if (parsed.source === "palette" && isEmailBlockType(parsed.type)) {
      return { source: "palette", type: parsed.type };
    }
    if (
      parsed.source === "canvas" &&
      typeof parsed.blockId === "string" &&
      typeof parsed.rowId === "string" &&
      typeof parsed.columnId === "string" &&
      typeof parsed.index === "number"
    ) {
      return {
        source: "canvas",
        blockId: parsed.blockId,
        rowId: parsed.rowId,
        columnId: parsed.columnId,
        index: parsed.index,
        type: isEmailBlockType(parsed.type) ? parsed.type : undefined,
      };
    }
  } catch {
    return activeBlockDrag ? { ...activeBlockDrag } : undefined;
  }
  return activeBlockDrag ? { ...activeBlockDrag } : undefined;
}

export function beginBlockDragSession(dataTransfer: DataTransfer, drag: BlockDrag, label: string): void {
  activeBlockDrag = drag;
  writeBlockDrag(dataTransfer, drag);
  setBlockDragBadge(dataTransfer, label);
}

export function endBlockDragSession(): void {
  activeBlockDrag = undefined;
}

export function getActiveBlockDrag(): BlockDrag | undefined {
  return activeBlockDrag ? { ...activeBlockDrag } : undefined;
}
