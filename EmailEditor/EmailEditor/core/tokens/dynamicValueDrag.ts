import * as React from "react";
import { tokenFor } from "./tokenContracts";
import { DynamicContentDefinition, DynamicContentKind } from "../../types";

export const DYNAMIC_VALUE_MIME = "application/x-landen-dynamic-value";

export interface DynamicValueDragPayload {
  key: string;
  displayName: string;
  sourcePath: string;
  kind: DynamicContentKind;
}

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

  try {
    dataTransfer.setData(DYNAMIC_VALUE_MIME, JSON.stringify(payload));
  } catch {
    // Same-window activeDynamicValueDrag still preserves the structured payload.
  }

  const token = tokenFor(definition.key);
  try {
    dataTransfer.setData("text/plain", token);
  } catch {
    // No-op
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

export function hasDynamicValueDragData(dataTransfer?: DataTransfer | null): boolean {
  if (!dataTransfer) return Boolean(activeDynamicValueDrag);
  return transferHasPrivateType(dataTransfer) || Boolean(activeDynamicValueDrag);
}

export function startDynamicValueDrag(
  eventOrDataTransfer: React.DragEvent<HTMLElement> | DataTransfer,
  definition: DynamicContentDefinition,
): void {
  const dt = "dataTransfer" in eventOrDataTransfer ? eventOrDataTransfer.dataTransfer : eventOrDataTransfer;
  if (dt) beginDynamicValueDrag(dt, definition);
}

export function readDynamicValueDrag(
  eventOrDataTransfer?: Pick<React.DragEvent<HTMLElement>, "dataTransfer"> | DragEvent | DataTransfer | null,
): DynamicValueDragPayload | undefined {
  if (!eventOrDataTransfer) return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;
  const dataTransfer = "dataTransfer" in eventOrDataTransfer ? eventOrDataTransfer.dataTransfer : eventOrDataTransfer;
  if (!dataTransfer) return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;

  try {
    const raw = dataTransfer.getData(DYNAMIC_VALUE_MIME);
    if (raw) {
      const parsed = normalizePayload(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Fall through
  }

  if (transferHasPrivateType(dataTransfer) && activeDynamicValueDrag) {
    return { ...activeDynamicValueDrag };
  }
  return activeDynamicValueDrag ? { ...activeDynamicValueDrag } : undefined;
}
