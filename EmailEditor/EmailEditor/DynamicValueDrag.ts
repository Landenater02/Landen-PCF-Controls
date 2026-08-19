import * as React from "react";
import { tokenFor } from "./emailDocument";
import { DynamicContentDefinition, DynamicContentKind } from "./types";

export const DYNAMIC_VALUE_MIME = "application/x-landen-dynamic-value";

export interface DynamicValueDragPayload {
  key: string;
  displayName: string;
  sourcePath: string;
  kind: DynamicContentKind;
}

/**
 * Native HTML drag data is deliberately protected during dragenter/dragover.
 * Keep a same-window session copy so editor surfaces can make deterministic
 * acceptance decisions without trying to read protected DataTransfer payloads.
 * The DataTransfer payload remains the portable source of truth at drop time.
 */
let activeDynamicValueDrag: DynamicValueDragPayload | undefined;

export function payloadFor(definition: DynamicContentDefinition): DynamicValueDragPayload {
  return {
    key: definition.key,
    displayName: definition.displayName,
    sourcePath: definition.sourcePath,
    kind: definition.kind || "text",
  };
}

function normalizeKind(value: unknown): DynamicContentKind {
  return value === "image"
    || value === "condition"
    || value === "relatedItems"
    ? value
    : "text";
}

function normalizePayload(value: unknown): DynamicValueDragPayload | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Partial<DynamicValueDragPayload>;
  if (typeof candidate.key !== "string" || !candidate.key.trim()) return undefined;
  if (typeof candidate.displayName !== "string" || !candidate.displayName.trim()) return undefined;
  return {
    key: candidate.key,
    displayName: candidate.displayName,
    sourcePath: typeof candidate.sourcePath === "string" ? candidate.sourcePath : "",
    kind: normalizeKind(candidate.kind),
  };
}

function transferTypes(dataTransfer: DataTransfer): string[] {
  try {
    return Array.from(dataTransfer.types || []).map((type) => String(type).toLocaleLowerCase());
  } catch {
    return [];
  }
}

function transferHasPrivateType(dataTransfer: DataTransfer): boolean {
  return transferTypes(dataTransfer).includes(DYNAMIC_VALUE_MIME);
}

export function writeDynamicValueDragData(
  dataTransfer: DataTransfer,
  definition: DynamicContentDefinition,
): void {
  const payload = payloadFor(definition);
  try {
    dataTransfer.effectAllowed = "copy";
  } catch {
    // Same-window activeDynamicValueDrag remains enough for first-party targets.
  }

  // Custom MIME is the structured contract between first-party editor surfaces.
  // Keep each setData isolated: embedded browser hosts can reject one format
  // while still allowing the plain-text fallback.
  try {
    dataTransfer.setData(DYNAMIC_VALUE_MIME, JSON.stringify(payload));
  } catch {
    // Same-window activeDynamicValueDrag still preserves the structured payload.
  }

  const token = tokenFor(definition.key);
  try {
    dataTransfer.setData("text/plain", token);
  } catch {
    // No-op: structured drag data may still be available.
  }
}

export function beginDynamicValueDrag(
  dataTransfer: DataTransfer,
  definition: DynamicContentDefinition,
): void {
  activeDynamicValueDrag = payloadFor(definition);
  writeDynamicValueDragData(dataTransfer, definition);
}

export function endDynamicValueDrag(): void {
  activeDynamicValueDrag = undefined;
}

export function getActiveDynamicValueDrag(): DynamicValueDragPayload | undefined {
  return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;
}

export function hasDynamicValueDragData(dataTransfer: DataTransfer): boolean {
  // During dragover, the HTML drag data store is in protected mode: formats can
  // be enumerated, but their values are not readable. Never call getData here.
  return transferHasPrivateType(dataTransfer) || Boolean(activeDynamicValueDrag);
}

export function startDynamicValueDrag(
  event: React.DragEvent<HTMLElement>,
  definition: DynamicContentDefinition,
): void {
  beginDynamicValueDrag(event.dataTransfer, definition);
}

export function readDynamicValueDrag(
  event: Pick<React.DragEvent<HTMLElement>, "dataTransfer"> | DragEvent,
): DynamicValueDragPayload | undefined {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;

  // getData is only dependable at dragstart/drop. Try it first; if an embedded
  // host strips the custom payload, fall back to the same-window drag session.
  try {
    const raw = dataTransfer.getData(DYNAMIC_VALUE_MIME);
    if (raw) {
      const parsed = normalizePayload(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to the same-window session copy.
  }

  if (transferHasPrivateType(dataTransfer) && activeDynamicValueDrag) {
    return { ...activeDynamicValueDrag };
  }
  return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;
}
