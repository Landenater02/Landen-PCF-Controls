import * as React from "react";
import {
  addBlockToDesign,
  createDynamicTokenNode,
  createEmailBlock,
  createEmailElementId,
  createEmailRow,
  EmailAlignment,
  EmailBlock,
  EmailBlockType,
  EmailColumn,
  EmailRow,
  EmailSpacing,
  EmailVerticalAlignment,
  LandenEmailDesign,
  normalizeLandenEmailDesign,
  RichTextDocument,
  sanitizeEmailHtmlFragment,
} from "./emailBodyModel";
import {
  getActiveDynamicValueDrag,
  hasDynamicValueDragData,
  readDynamicValueDrag,
} from "./DynamicValueDrag";
import {
  AtomicTokenInput,
  AtomicTokenInputHandle,
} from "./AtomicTokenInput";
import {
  TiptapFormattingToolbar,
  TiptapTokenEditor,
  TiptapTokenEditorHandle,
} from "./TiptapTokenEditor";
import { DynamicContentDefinition } from "./types";

const EMAIL_BLOCK_MIME = "application/x-landen-email-block";
/**
 * The authoring canvas is intentionally larger than the delivered email.
 * Unlike CSS zoom/transform this scales the real editable geometry, keeping
 * caret hit-testing and drag/drop coordinates reliable in embedded browsers.
 */
const AUTHORING_SCALE = 1.6;

function authoringPx(value: number): number {
  return Math.round(value * AUTHORING_SCALE * 100) / 100;
}

const BLOCK_PALETTE: readonly {
  type: EmailBlockType;
  label: string;
  description: string;
}[] = [
  { type: "paragraph", label: "Text", description: "Formatted paragraphs and lists" },
  { type: "heading", label: "Heading", description: "A title or section heading" },
  { type: "button", label: "Button", description: "A linked call to action" },
  { type: "image", label: "Image", description: "A static or personalized image" },
  { type: "divider", label: "Divider", description: "A horizontal rule" },
  { type: "spacer", label: "Spacer", description: "Adjustable vertical space" },
  { type: "html", label: "HTML", description: "Raw HTML with personalized values" },
];

interface PaletteBlockDrag {
  source: "palette";
  type: EmailBlockType;
}

interface CanvasBlockDrag {
  source: "canvas";
  blockId: string;
  rowId: string;
  columnId: string;
  index: number;
}

type BlockDrag = PaletteBlockDrag | CanvasBlockDrag;

interface BlockLocation {
  rowId: string;
  columnId: string;
  index: number;
  rowIndex: number;
  columnIndex: number;
}

interface ActiveEditorTarget {
  kind: "rich" | "atomic";
  key: string;
}

export interface EmailBodyEditorProps {
  design: LandenEmailDesign;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  onChange: (design: LandenEmailDesign) => void;
  /** Optional authoring panel rendered inside the shared right rail. */
  sidePanel?: React.ReactNode;
}

export interface EmailBodyEditorHandle {
  insertDynamic: (definition: DynamicContentDefinition) => boolean;
}

function tokenFor(definition: DynamicContentDefinition): string {
  return `{{${definition.key}}}`;
}

function isEmailBlockType(value: unknown): value is EmailBlockType {
  return value === "paragraph"
    || value === "heading"
    || value === "button"
    || value === "image"
    || value === "divider"
    || value === "spacer"
    || value === "html";
}

function writeBlockDrag(dataTransfer: DataTransfer, value: BlockDrag): void {
  // Some embedded webviews are stricter about custom MIME types than Chromium.
  // Keep each write isolated so our same-window drag session still works even
  // when one DataTransfer format is rejected by the host.
  try {
    dataTransfer.effectAllowed = value.source === "palette" ? "copy" : "move";
  } catch {
    // The browser default remains usable; activeBlockDragRef is the fallback.
  }
  try {
    dataTransfer.setData(EMAIL_BLOCK_MIME, JSON.stringify(value));
  } catch {
    // Same-window activeBlockDragRef preserves the structured payload.
  }
  try {
    dataTransfer.setData("text/plain", value.source === "palette" ? value.type : "Email content block");
  } catch {
    // No-op: the private format/session may still be available.
  }
}

function blockDropEffect(dataTransfer: DataTransfer, drag?: BlockDrag): "copy" | "move" {
  if (drag) return drag.source === "palette" ? "copy" : "move";
  try {
    const allowed = String(dataTransfer.effectAllowed || "").toLocaleLowerCase();
    if (allowed === "copy" || allowed === "copylink") return "copy";
    if (allowed === "move" || allowed === "movelink") return "move";
    if (allowed.includes("copy") && !allowed.includes("move")) return "copy";
  } catch {
    // Fall through to move. First-party palette/canvas drags carry `drag` above.
  }
  return "move";
}

function setBlockDragBadge(dataTransfer: DataTransfer, label: string): void {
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
    // The browser's native drag image remains a safe fallback.
  }
}

function hasBlockDrag(dataTransfer: DataTransfer): boolean {
  try {
    return Array.from(dataTransfer.types || [])
      .some((type) => String(type).toLocaleLowerCase() === EMAIL_BLOCK_MIME);
  } catch {
    return false;
  }
}

function readBlockDrag(dataTransfer: DataTransfer): BlockDrag | undefined {
  let raw = "";
  try {
    raw = dataTransfer.getData(EMAIL_BLOCK_MIME);
  } catch {
    return undefined;
  }
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<BlockDrag>;
    if (parsed.source === "palette" && isEmailBlockType(parsed.type)) {
      return { source: "palette", type: parsed.type };
    }
    if (parsed.source === "canvas"
      && typeof parsed.blockId === "string"
      && typeof parsed.rowId === "string"
      && typeof parsed.columnId === "string"
      && typeof parsed.index === "number") {
      return {
        source: "canvas",
        blockId: parsed.blockId,
        rowId: parsed.rowId,
        columnId: parsed.columnId,
        index: parsed.index,
      };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function locationOf(design: LandenEmailDesign, blockId: string): BlockLocation | undefined {
  for (let rowIndex = 0; rowIndex < design.rows.length; rowIndex += 1) {
    const row = design.rows[rowIndex];
    for (let columnIndex = 0; columnIndex < row.columns.length; columnIndex += 1) {
      const column = row.columns[columnIndex];
      const index = column.blocks.findIndex((block) => block.id === blockId);
      if (index >= 0) {
        return { rowId: row.id, columnId: column.id, index, rowIndex, columnIndex };
      }
    }
  }
  return undefined;
}

function blockById(design: LandenEmailDesign, blockId: string | undefined): EmailBlock | undefined {
  if (!blockId) return undefined;
  const location = locationOf(design, blockId);
  return location
    ? design.rows[location.rowIndex].columns[location.columnIndex].blocks[location.index]
    : undefined;
}

function columnById(design: LandenEmailDesign, columnId: string | undefined): EmailColumn | undefined {
  if (!columnId) return undefined;
  for (const row of design.rows) {
    const column = row.columns.find((candidate) => candidate.id === columnId);
    if (column) return column;
  }
  return undefined;
}

function firstColumn(design: LandenEmailDesign): EmailColumn | undefined {
  return design.rows[0]?.columns[0];
}

function firstBlock(design: LandenEmailDesign): EmailBlock | undefined {
  for (const row of design.rows) {
    for (const column of row.columns) {
      if (column.blocks[0]) return column.blocks[0];
    }
  }
  return undefined;
}

function mapColumn(
  design: LandenEmailDesign,
  rowId: string,
  columnId: string,
  update: (column: EmailColumn) => EmailColumn,
): LandenEmailDesign {
  return {
    ...design,
    rows: design.rows.map((row) => row.id !== rowId ? row : {
      ...row,
      columns: row.columns.map((column) => column.id === columnId ? update(column) : column),
    }),
  };
}

function updateBlockById(
  design: LandenEmailDesign,
  blockId: string,
  update: (block: EmailBlock) => EmailBlock,
): LandenEmailDesign {
  const location = locationOf(design, blockId);
  if (!location) return design;
  return mapColumn(design, location.rowId, location.columnId, (column) => ({
    ...column,
    blocks: column.blocks.map((block) => block.id === blockId ? update(block) : block),
  }));
}

function removeBlockById(design: LandenEmailDesign, blockId: string): LandenEmailDesign {
  const location = locationOf(design, blockId);
  if (!location) return design;
  return mapColumn(design, location.rowId, location.columnId, (column) => ({
    ...column,
    blocks: column.blocks.filter((block) => block.id !== blockId),
  }));
}

function moveBlock(
  design: LandenEmailDesign,
  source: CanvasBlockDrag,
  targetRowId: string,
  targetColumnId: string,
  requestedIndex: number,
): LandenEmailDesign {
  const current = locationOf(design, source.blockId);
  if (!current) return design;
  const moving = blockById(design, source.blockId);
  if (!moving) return design;

  let insertionIndex = requestedIndex;
  if (current.columnId === targetColumnId && current.rowId === targetRowId && current.index < requestedIndex) {
    insertionIndex -= 1;
  }

  const without = removeBlockById(design, source.blockId);
  return addBlockToDesign(without, targetRowId, targetColumnId, moving, insertionIndex);
}

function cloneBlock(block: EmailBlock, definitions: DynamicContentDefinition[]): EmailBlock {
  return createEmailBlock(
    block.type,
    { ...(block as unknown as Record<string, unknown>), id: createEmailElementId(block.type) },
    definitions,
  );
}

function cloneColumn(column: EmailColumn, definitions: DynamicContentDefinition[]): EmailColumn {
  return {
    ...column,
    id: createEmailElementId("column"),
    padding: { ...column.padding },
    blocks: column.blocks.map((block) => cloneBlock(block, definitions)),
  };
}

function cloneRow(row: EmailRow, definitions: DynamicContentDefinition[]): EmailRow {
  return {
    ...row,
    id: createEmailElementId("row"),
    padding: { ...row.padding },
    columns: row.columns.map((column) => cloneColumn(column, definitions)),
  };
}

function tokenDocument(
  definition: DynamicContentDefinition,
  root: "paragraph" | "heading" = "paragraph",
): RichTextDocument {
  return {
    type: "doc",
    content: [{
      type: root,
      ...(root === "heading" ? { attrs: { level: 2 } } : {}),
      content: [createDynamicTokenNode(definition.key, definition.displayName)],
    }],
  };
}

function tiptapDocumentForEditor(
  document: RichTextDocument,
  definitions: DynamicContentDefinition[],
): RichTextDocument {
  const byKey = new Map(definitions.map((definition) => [definition.key.toLocaleLowerCase(), definition]));
  const enrich = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(enrich);
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    if (record.type === "dynamicToken") {
      const attrs = record.attrs && typeof record.attrs === "object" && !Array.isArray(record.attrs)
        ? record.attrs as Record<string, unknown>
        : {};
      const currentKey = typeof attrs.key === "string" ? attrs.key : "";
      const definition = byKey.get(currentKey.toLocaleLowerCase());
      const key = definition?.key.toLocaleLowerCase() ?? currentKey.toLocaleLowerCase();
      const currentLabel = typeof attrs.label === "string" ? attrs.label : "";
      const currentPath = typeof attrs.path === "string" ? attrs.path : "";
      return {
        ...record,
        attrs: {
          ...attrs,
          key,
          label: definition?.displayName ?? currentLabel,
          path: definition?.sourcePath ?? currentPath,
        },
      };
    }
    return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, enrich(value)]));
  };
  return enrich(document) as RichTextDocument;
}

function withHeadingLevel(
  document: RichTextDocument,
  level: 1 | 2 | 3 | 4 | 5 | 6,
): RichTextDocument {
  if (!Array.isArray(document.content)) return document;
  const nodes = document.content as unknown[];
  const content: unknown[] = nodes.map((node): unknown => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return node;
    const record = node as Record<string, unknown>;
    return record.type === "heading"
      ? { ...record, attrs: { ...(typeof record.attrs === "object" && record.attrs ? record.attrs : {}), level } }
      : record;
  });
  return { ...document, content };
}

function blockForDynamicDefinition(
  definition: DynamicContentDefinition,
  definitions: DynamicContentDefinition[],
): EmailBlock {
  if (definition.kind === "image") {
    return createEmailBlock("image", {
      src: tokenFor(definition),
      alt: definition.displayName,
    }, definitions);
  }
  return createEmailBlock("paragraph", {
    content: tokenDocument(definition),
  }, definitions);
}

function alignClass(align: EmailAlignment): string {
  return `is-${align}`;
}

function clampNumber(value: string, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}

interface InspectorFieldProps {
  label: string;
  hint?: string;
  children: React.ReactNode;
}

const InspectorField: React.FC<InspectorFieldProps> = ({ label, hint, children }) => (
  <label className="landen-email-body-editor__field">
    <span>{label}</span>
    {children}
    {hint ? <small>{hint}</small> : null}
  </label>
);

interface NumberFieldProps {
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  step?: number;
  disabled: boolean;
  suffix?: string;
  onChange: (value: number) => void;
}

const NumberField: React.FC<NumberFieldProps> = ({
  label,
  value,
  minimum,
  maximum,
  step = 1,
  disabled,
  suffix,
  onChange,
}) => (
  <InspectorField label={label}>
    <span className="landen-email-body-editor__number-input">
      <input
        type="number"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(clampNumber(event.currentTarget.value, value, minimum, maximum))}
      />
      {suffix ? <em>{suffix}</em> : null}
    </span>
  </InspectorField>
);

interface ColorFieldProps {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

const ColorField: React.FC<ColorFieldProps> = ({ label, value, disabled, onChange }) => {
  const color = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
  return (
    <InspectorField label={label}>
      <span className="landen-email-body-editor__color-input">
        <input
          type="color"
          value={color}
          disabled={disabled}
          aria-label={label}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        <input
          type="text"
          value={value}
          disabled={disabled}
          aria-label={`${label} value`}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </span>
    </InspectorField>
  );
};

interface AlignmentFieldProps {
  value: EmailAlignment;
  disabled: boolean;
  onChange: (value: EmailAlignment) => void;
}

const AlignmentField: React.FC<AlignmentFieldProps> = ({ value, disabled, onChange }) => (
  <InspectorField label="Alignment">
    <span className="landen-email-body-editor__segmented">
      {(["left", "center", "right"] as EmailAlignment[]).map((alignment) => (
        <button
          key={alignment}
          type="button"
          className={value === alignment ? "is-active" : ""}
          aria-pressed={value === alignment}
          disabled={disabled}
          onClick={() => onChange(alignment)}
        >
          {alignment.charAt(0).toLocaleUpperCase() + alignment.slice(1)}
        </button>
      ))}
    </span>
  </InspectorField>
);

interface SpacingFieldsProps {
  value: EmailSpacing;
  disabled: boolean;
  onChange: (value: EmailSpacing) => void;
}

const SpacingFields: React.FC<SpacingFieldsProps> = ({ value, disabled, onChange }) => (
  <fieldset className="landen-email-body-editor__spacing">
    <legend>Padding ({value.top}px {value.right}px {value.bottom}px {value.left}px)</legend>
    {(["top", "right", "bottom", "left"] as (keyof EmailSpacing)[]).map((side) => (
      <label key={side}>
        <span>{side.charAt(0).toLocaleUpperCase() + side.slice(1)}</span>
        <input
          type="number"
          min={0}
          max={240}
          value={value[side]}
          disabled={disabled}
          onChange={(event) => onChange({
            ...value,
            [side]: clampNumber(event.currentTarget.value, value[side], 0, 240),
          })}
        />
      </label>
    ))}
  </fieldset>
);

interface InsertionZoneProps {
  disabled: boolean;
  active: boolean;
  drag?: BlockDrag;
  onInsert: (drag: BlockDrag) => void;
  onActiveChange: (active: boolean) => void;
}

const InsertionZone: React.FC<InsertionZoneProps> = ({
  disabled,
  active,
  drag,
  onInsert,
  onActiveChange,
}) => (
  <div
    className={`landen-email-body-editor__insertion${drag ? " is-drag-mode" : ""}${active ? " is-active" : ""}`}
    aria-hidden="true"
    onDragEnter={(event) => {
      if (!disabled && (drag || hasBlockDrag(event.dataTransfer))) {
        event.preventDefault();
        onActiveChange(true);
      }
    }}
    onDragOver={(event) => {
      if (!disabled && (drag || hasBlockDrag(event.dataTransfer))) {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = blockDropEffect(event.dataTransfer, drag);
        onActiveChange(true);
      }
    }}
    onDragLeave={(event) => {
      const related = event.relatedTarget as Node | null;
      if (!related || !event.currentTarget.contains(related)) onActiveChange(false);
    }}
    onDrop={(event) => {
      if (disabled) return;
      const dropped = readBlockDrag(event.dataTransfer) ?? drag;
      if (!dropped) return;
      event.preventDefault();
      event.stopPropagation();
      onActiveChange(false);
      onInsert(dropped);
    }}
  >
    <span>Drop here</span>
  </div>
);

export const EmailBodyEditor = React.forwardRef<EmailBodyEditorHandle, EmailBodyEditorProps>(({
  design,
  definitions,
  disabled,
  onChange,
  sidePanel,
}, forwardedRef) => {
  const normalizedDesign = React.useMemo(
    () => normalizeLandenEmailDesign(design, definitions),
    [design, definitions],
  );
  const initialBlock = firstBlock(normalizedDesign);
  const initialColumn = initialBlock
    ? locationOf(normalizedDesign, initialBlock.id)?.columnId
    : firstColumn(normalizedDesign)?.id;
  const [selectedBlockId, setSelectedBlockId] = React.useState<string | undefined>(initialBlock?.id);
  const [selectedColumnId, setSelectedColumnId] = React.useState<string | undefined>(initialColumn);
  const [activeInsertion, setActiveInsertion] = React.useState("");
  const [draggingBlockId, setDraggingBlockId] = React.useState<string>();
  const [dynamicDropBlockId, setDynamicDropBlockId] = React.useState<string>();
  const [dynamicDropColumnId, setDynamicDropColumnId] = React.useState<string>();
  const [sidePaneMode, setSidePaneMode] = React.useState<"settings" | "dynamic">("settings");
  const [richToolbarRevision, setRichToolbarRevision] = React.useState(0);
  const [activeBlockDrag, setActiveBlockDrag] = React.useState<BlockDrag>();
  const activeBlockDragRef = React.useRef<BlockDrag>();
  const suppressPaletteClickRef = React.useRef(false);
  const richEditorsRef = React.useRef<Map<string, TiptapTokenEditorHandle>>(new Map());
  const atomicEditorsRef = React.useRef<Map<string, AtomicTokenInputHandle>>(new Map());
  const activeEditorRef = React.useRef<ActiveEditorTarget>();

  const selectedBlock = blockById(normalizedDesign, selectedBlockId);
  const selectedLocation = selectedBlockId ? locationOf(normalizedDesign, selectedBlockId) : undefined;
  const selectedColumn = columnById(normalizedDesign, selectedColumnId)
    ?? (selectedLocation
      ? normalizedDesign.rows[selectedLocation.rowIndex].columns[selectedLocation.columnIndex]
      : undefined)
    ?? firstColumn(normalizedDesign);
  const selectedColumnRow = selectedColumn
    ? normalizedDesign.rows.find((row) => row.columns.some((column) => column.id === selectedColumn.id))
    : undefined;

  React.useEffect(() => {
    if (selectedBlockId === undefined || blockById(normalizedDesign, selectedBlockId)) return;
    const fallback = firstBlock(normalizedDesign);
    setSelectedBlockId(fallback?.id);
    if (fallback) setSelectedColumnId(locationOf(normalizedDesign, fallback.id)?.columnId);
  }, [normalizedDesign, selectedBlockId]);

  React.useEffect(() => {
    if (selectedColumnId && columnById(normalizedDesign, selectedColumnId)) return;
    setSelectedColumnId(selectedLocation?.columnId ?? firstColumn(normalizedDesign)?.id);
  }, [normalizedDesign, selectedColumnId, selectedLocation]);

  const emit = React.useCallback((next: LandenEmailDesign): void => {
    onChange(normalizeLandenEmailDesign(next, definitions));
  }, [definitions, onChange]);

  const selectBlock = React.useCallback((blockId: string): void => {
    activeEditorRef.current = undefined;
    setSelectedBlockId((current) => current === blockId ? current : blockId);
    const location = locationOf(normalizedDesign, blockId);
    if (location) setSelectedColumnId((current) => current === location.columnId ? current : location.columnId);
    if (blockById(normalizedDesign, blockId)?.type === "html") setSidePaneMode("settings");
  }, [normalizedDesign]);

  const updateBlock = React.useCallback((
    blockId: string,
    update: (block: EmailBlock) => EmailBlock,
  ): void => {
    emit(updateBlockById(normalizedDesign, blockId, update));
  }, [emit, normalizedDesign]);

  const setRichRef = React.useCallback((key: string, instance: TiptapTokenEditorHandle | null): void => {
    if (instance) richEditorsRef.current.set(key, instance);
    else richEditorsRef.current.delete(key);
  }, []);

  const setAtomicRef = React.useCallback((key: string, instance: AtomicTokenInputHandle | null): void => {
    if (instance) atomicEditorsRef.current.set(key, instance);
    else atomicEditorsRef.current.delete(key);
  }, []);

  const markRichActive = React.useCallback((key: string): void => {
    activeEditorRef.current = { kind: "rich", key };
  }, []);

  const markAtomicActive = React.useCallback((key: string): void => {
    activeEditorRef.current = { kind: "atomic", key };
  }, []);

  const beginBlockDrag = React.useCallback((dataTransfer: DataTransfer, drag: BlockDrag, label: string): void => {
    writeBlockDrag(dataTransfer, drag);
    setBlockDragBadge(dataTransfer, label);
    activeBlockDragRef.current = drag;
    setActiveBlockDrag(drag);
    if (drag.source === "palette") suppressPaletteClickRef.current = true;
    if (drag.source === "canvas") setDraggingBlockId(drag.blockId);
  }, []);

  const endBlockDrag = React.useCallback((): void => {
    const ended = activeBlockDragRef.current;
    activeBlockDragRef.current = undefined;
    setActiveBlockDrag(undefined);
    setDraggingBlockId(undefined);
    setActiveInsertion("");
    // Browsers can synthesize a click on a draggable button after dragend.
    // Keep that click from adding a duplicate palette block, then reset.
    if (ended?.source === "palette") {
      window.setTimeout(() => { suppressPaletteClickRef.current = false; }, 250);
    }
  }, []);

  const addBlock = React.useCallback((
    type: EmailBlockType,
    rowId?: string,
    columnId?: string,
    index?: number,
  ): EmailBlock | undefined => {
    if (disabled) return undefined;
    let targetRowId = rowId;
    let targetColumnId = columnId;
    if (!targetRowId || !targetColumnId) {
      const location = selectedBlockId ? locationOf(normalizedDesign, selectedBlockId) : undefined;
      if (location) {
        targetRowId = location.rowId;
        targetColumnId = selectedColumnId ?? location.columnId;
      } else {
        const column = selectedColumn ?? firstColumn(normalizedDesign);
        const row = normalizedDesign.rows.find((candidate) => candidate.columns.some((item) => item.id === column?.id));
        targetRowId = row?.id;
        targetColumnId = column?.id;
      }
    }
    if (!targetRowId || !targetColumnId) return undefined;
    const block = createEmailBlock(type, {}, definitions);
    emit(addBlockToDesign(normalizedDesign, targetRowId, targetColumnId, block, index));
    setSelectedBlockId(block.id);
    setSelectedColumnId(targetColumnId);
    if (block.type === "html") setSidePaneMode("settings");
    return block;
  }, [definitions, disabled, emit, normalizedDesign, selectedBlockId, selectedColumn, selectedColumnId]);

  const insertDraggedBlock = React.useCallback((
    drag: BlockDrag,
    rowId: string,
    columnId: string,
    index: number,
  ): void => {
    if (disabled) return;
    if (drag.source === "palette") {
      addBlock(drag.type, rowId, columnId, index);
      endBlockDrag();
      return;
    }
    emit(moveBlock(normalizedDesign, drag, rowId, columnId, index));
    setSelectedBlockId(drag.blockId);
    setSelectedColumnId(columnId);
    endBlockDrag();
  }, [addBlock, disabled, emit, endBlockDrag, normalizedDesign]);

  const insertDynamicAsBlock = React.useCallback((
    definition: DynamicContentDefinition,
    rowId?: string,
    columnId?: string,
  ): boolean => {
    if (disabled) return false;
    const targetColumnId = columnId ?? selectedColumn?.id;
    let targetRowId = rowId;
    if (!targetRowId && targetColumnId) {
      targetRowId = normalizedDesign.rows.find(
        (row) => row.columns.some((column) => column.id === targetColumnId),
      )?.id;
    }
    if (!targetRowId || !targetColumnId) return false;
    const block = blockForDynamicDefinition(definition, definitions);
    emit(addBlockToDesign(normalizedDesign, targetRowId, targetColumnId, block));
    setSelectedBlockId(block.id);
    setSelectedColumnId(targetColumnId);
    return true;
  }, [definitions, disabled, emit, normalizedDesign, selectedColumn]);

  React.useImperativeHandle(forwardedRef, () => ({
    insertDynamic: (definition: DynamicContentDefinition): boolean => {
      const active = activeEditorRef.current;
      if (active?.kind === "rich") {
        const editor = richEditorsRef.current.get(active.key);
        if (editor?.insertDynamic(definition)) return true;
      }
      if (active?.kind === "atomic") {
        const editor = atomicEditorsRef.current.get(active.key);
        if (editor?.insertDynamic(definition)) return true;
      }

      if (selectedBlock) {
        if (selectedBlock.type === "paragraph"
          || selectedBlock.type === "heading"
          || selectedBlock.type === "button") {
          const editor = richEditorsRef.current.get(`rich:${selectedBlock.id}`);
          if (editor?.insertDynamic(definition)) return true;
        }
        const defaultAtomicKey = selectedBlock.type === "image"
          ? `atomic:${selectedBlock.id}:src`
          : selectedBlock.type === "html"
            ? `atomic:${selectedBlock.id}:html`
            : undefined;
        if (defaultAtomicKey && atomicEditorsRef.current.get(defaultAtomicKey)?.insertDynamic(definition)) {
          return true;
        }
        // The HTML source editor intentionally lives only in Settings. If the
        // user is browsing Dynamic content, insertion still targets the HTML
        // block instead of unexpectedly creating a new content block.
        if (selectedBlock.type === "html") {
          updateBlock(selectedBlock.id, (current) => current.type === "html"
            ? { ...current, html: `${current.html}${current.html && !/\s$/.test(current.html) ? " " : ""}${tokenFor(definition)}` }
            : current);
          setSidePaneMode("settings");
          return true;
        }
      }
      return insertDynamicAsBlock(definition);
    },
  }), [insertDynamicAsBlock, selectedBlock, updateBlock]);

  const addRow = (columnCount: number): void => {
    if (disabled) return;
    const row = createEmailRow(columnCount);
    const afterRowId = selectedLocation?.rowId
      ?? normalizedDesign.rows.find((candidate) => candidate.columns.some((column) => column.id === selectedColumn?.id))?.id;
    const index = afterRowId
      ? normalizedDesign.rows.findIndex((candidate) => candidate.id === afterRowId) + 1
      : normalizedDesign.rows.length;
    const rows = [...normalizedDesign.rows];
    rows.splice(Math.max(0, index), 0, row);
    emit({ ...normalizedDesign, rows });
    setSelectedBlockId(undefined);
    setSelectedColumnId(row.columns[0].id);
  };

  const updateRow = (rowId: string, update: (row: EmailRow) => EmailRow): void => {
    emit({
      ...normalizedDesign,
      rows: normalizedDesign.rows.map((row) => row.id === rowId ? update(row) : row),
    });
  };

  const moveRow = (rowId: string, direction: -1 | 1): void => {
    const index = normalizedDesign.rows.findIndex((row) => row.id === rowId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= normalizedDesign.rows.length) return;
    const rows = [...normalizedDesign.rows];
    const [row] = rows.splice(index, 1);
    rows.splice(target, 0, row);
    emit({ ...normalizedDesign, rows });
  };

  const deleteRow = (rowId: string): void => {
    if (disabled) return;
    const removed = normalizedDesign.rows.find((row) => row.id === rowId);
    let rows = normalizedDesign.rows.filter((row) => row.id !== rowId);
    if (rows.length === 0) rows = [createEmailRow(1)];
    emit({ ...normalizedDesign, rows });
    if (removed?.columns.some((column) => column.id === selectedColumnId)) {
      setSelectedBlockId(undefined);
      setSelectedColumnId(rows[0].columns[0].id);
    }
  };

  const duplicateRow = (row: EmailRow): void => {
    if (disabled) return;
    const copy = cloneRow(row, definitions);
    const index = normalizedDesign.rows.findIndex((candidate) => candidate.id === row.id);
    const rows = [...normalizedDesign.rows];
    rows.splice(index + 1, 0, copy);
    emit({ ...normalizedDesign, rows });
    setSelectedBlockId(copy.columns[0].blocks[0]?.id);
    setSelectedColumnId(copy.columns[0].id);
  };

  const deleteBlock = (blockId: string): void => {
    if (disabled) return;
    const location = locationOf(normalizedDesign, blockId);
    emit(removeBlockById(normalizedDesign, blockId));
    if (selectedBlockId === blockId) {
      const column = location
        ? normalizedDesign.rows[location.rowIndex].columns[location.columnIndex]
        : undefined;
      const replacement = column?.blocks[location ? Math.max(0, location.index - 1) : 0];
      setSelectedBlockId(replacement && replacement.id !== blockId ? replacement.id : undefined);
    }
  };

  const duplicateBlock = (block: EmailBlock): void => {
    if (disabled) return;
    const location = locationOf(normalizedDesign, block.id);
    if (!location) return;
    const copy = cloneBlock(block, definitions);
    emit(addBlockToDesign(normalizedDesign, location.rowId, location.columnId, copy, location.index + 1));
    setSelectedBlockId(copy.id);
    setSelectedColumnId(location.columnId);
  };

  const nudgeBlock = (block: EmailBlock, direction: -1 | 1): void => {
    const location = locationOf(normalizedDesign, block.id);
    if (!location) return;
    const column = normalizedDesign.rows[location.rowIndex].columns[location.columnIndex];
    const target = location.index + direction;
    if (target < 0 || target >= column.blocks.length) return;
    const blocks = [...column.blocks];
    const [moving] = blocks.splice(location.index, 1);
    blocks.splice(target, 0, moving);
    emit(mapColumn(normalizedDesign, location.rowId, location.columnId, (current) => ({ ...current, blocks })));
  };

  const handleEmptyColumnDrop = (
    event: React.DragEvent<HTMLDivElement>,
    row: EmailRow,
    column: EmailColumn,
  ): void => {
    if (disabled || column.blocks.length > 0 || !hasDynamicValueDragData(event.dataTransfer)) return;
    setDynamicDropColumnId(undefined);
    const payload = readDynamicValueDrag(event);
    // Consume recognized first-party drags even if the host strips their payload;
    // otherwise the browser can insert the text/plain fallback into a child.
    event.preventDefault();
    event.stopPropagation();
    if (!payload) return;
    const definition = definitions.find(
      (candidate) => candidate.key.toLocaleLowerCase() === payload.key.toLocaleLowerCase(),
    );
    if (!definition) return;
    insertDynamicAsBlock(definition, row.id, column.id);
  };

  const renderRichBlock = (block: EmailBlock): React.ReactNode => {
    if (block.type !== "paragraph" && block.type !== "heading" && block.type !== "button") return null;
    const value = block.type === "button" ? block.label : block.content;
    const variant = block.type === "heading" ? "heading" : block.type;
    const richKey = `rich:${block.id}`;
    return (
      <TiptapTokenEditor
        ref={(instance) => setRichRef(richKey, instance)}
        value={tiptapDocumentForEditor(value, definitions)}
        definitions={definitions}
        disabled={disabled}
        variant={variant}
        showToolbar={false}
        onStateChange={() => {
          if (block.id === selectedBlockId) setRichToolbarRevision((revision) => revision + 1);
        }}
        placeholder={block.type === "heading" ? "Type a heading" : block.type === "button" ? "Button text" : "Start writing"}
        onFocus={() => {
          selectBlock(block.id);
          markRichActive(richKey);
        }}
        onChange={(next) => updateBlock(block.id, (current) => {
          if (current.type === "button") return { ...current, label: next, htmlFallback: undefined };
          if (current.type === "paragraph" || current.type === "heading") {
            return { ...current, content: next, htmlFallback: undefined };
          }
          return current;
        })}
      />
    );
  };

  const dynamicImageKey = (src: string): string | undefined => {
    const match = /^\{\{\s*([a-z][a-z0-9_]*)\s*}}$/i.exec(src.trim());
    return match?.[1];
  };

  const renderBlockContent = (block: EmailBlock): React.ReactNode => {
    if (block.type === "paragraph" || block.type === "heading" || block.type === "button") {
      return (
        <div
          className={`landen-email-body-editor__rich-preview landen-email-body-editor__rich-preview--${block.type} ${alignClass(block.align)}`}
          style={block.type === "button" ? {
            color: block.color,
            fontSize: `${authoringPx(block.fontSize)}px`,
          } : {
            color: block.color,
            fontSize: `${authoringPx(block.fontSize)}px`,
            lineHeight: block.lineHeight,
          }}
        >
          <div
            className={block.type === "button" ? "landen-email-body-editor__button-shell" : ""}
            style={block.type === "button" ? {
              backgroundColor: block.backgroundColor,
              border: `${block.borderWidth === 0 ? 0 : authoringPx(block.borderWidth)}px solid ${block.borderColor}`,
              borderRadius: `${authoringPx(block.borderRadius)}px`,
              padding: `${authoringPx(block.verticalPadding)}px ${authoringPx(block.horizontalPadding)}px`,
            } : undefined}
          >
            {renderRichBlock(block)}
          </div>
        </div>
      );
    }

    if (block.type === "image") {
      const dynamicKey = dynamicImageKey(block.src);
      const dynamic = dynamicKey
        ? definitions.find((definition) => definition.key.toLocaleLowerCase() === dynamicKey.toLocaleLowerCase())
        : undefined;
      if (dynamicKey) {
        return (
          <div className={`landen-email-body-editor__image-preview is-dynamic ${alignClass(block.align)}`}>
            {dynamic?.image?.placeholderUrl ? (
              <img src={dynamic.image.placeholderUrl} alt="" aria-hidden="true" />
            ) : <span className="landen-email-body-editor__image-glyph" aria-hidden="true">IMG</span>}
            <span>
              <small>Personalized image</small>
              <strong>{dynamic?.displayName ?? dynamicKey.replace(/^dts_/i, "").replace(/_/g, " ")}</strong>
              <code>{`{{${dynamicKey}}}`}</code>
            </span>
          </div>
        );
      }
      if (block.src.trim()) {
        return (
          <div className={`landen-email-body-editor__image-preview ${alignClass(block.align)}`}>
            <img
              src={block.src}
              alt={block.alt || "Email image preview"}
              style={{ maxWidth: "100%", width: `${authoringPx(block.width)}px` }}
            />
          </div>
        );
      }
      return (
        <div className="landen-email-body-editor__empty-image">
          <span aria-hidden="true">IMG</span>
          <strong>Choose an image</strong>
          <small>Use the inspector for a URL or a personalized image value.</small>
        </div>
      );
    }

    if (block.type === "divider") {
      return (
        <div className={`landen-email-body-editor__divider ${alignClass(block.align)}`}>
          <hr style={{ borderTop: `${authoringPx(block.thickness)}px ${block.style} ${block.color}`, width: `${block.width}%` }} />
        </div>
      );
    }

    if (block.type === "spacer") {
      return (
        <div className="landen-email-body-editor__spacer" style={{ height: `${authoringPx(block.height)}px` }}>
          <span>{block.height}px space</span>
        </div>
      );
    }

    const sanitizedHtml = sanitizeEmailHtmlFragment(block.html, definitions);
    const previewDocument = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:transparent;color:${normalizedDesign.settings.textColor};font-family:${normalizedDesign.settings.fontFamily};overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body>${sanitizedHtml || '<div style="padding:16px;color:#7a8794;font-family:Segoe UI,Arial,sans-serif;font-size:12px;border:1px dashed #c7d2dd">HTML preview will appear here.</div>'}</body></html>`;
    return (
      <div className="landen-email-body-editor__html-preview" aria-label="HTML rendered preview">
        <div className="landen-email-body-editor__html-preview-label">
          <strong>HTML preview</strong>
          <small>Edit source in Settings</small>
        </div>
        <iframe
          className="landen-email-body-editor__html-preview-frame"
          title="Rendered HTML block preview"
          sandbox="allow-same-origin"
          srcDoc={previewDocument}
          tabIndex={-1}
          onLoad={(event) => {
            try {
              const document = event.currentTarget.contentDocument;
              const measured = Math.max(120, document?.documentElement.scrollHeight ?? 180, document?.body.scrollHeight ?? 0);
              event.currentTarget.style.height = `${Math.min(2400, measured)}px`;
            } catch {
              event.currentTarget.style.height = "180px";
            }
          }}
        />
      </div>
    );
  };

  const renderBlock = (
    block: EmailBlock,
    row: EmailRow,
    column: EmailColumn,
    index: number,
  ): React.ReactNode => {
    const selected = block.id === selectedBlockId;
    return (
      <React.Fragment key={block.id}>
        <InsertionZone
          disabled={disabled}
          active={activeInsertion === `${column.id}:${index}`}
          drag={activeBlockDrag}
          onActiveChange={(active) => setActiveInsertion(active ? `${column.id}:${index}` : "")}
          onInsert={(drag) => insertDraggedBlock(drag, row.id, column.id, index)}
        />
        <article
          className={`landen-email-body-editor__block landen-email-body-editor__block--${block.type}${selected ? " is-selected" : ""}${draggingBlockId === block.id ? " is-dragging" : ""}${dynamicDropBlockId === block.id ? " is-dynamic-drop" : ""}`}
          data-block-id={block.id}
          aria-label={`${block.type} content block`}
          onDragOver={(event) => {
            if (disabled) return;
            const drag = activeBlockDragRef.current;
            if (drag || hasBlockDrag(event.dataTransfer)) {
              event.preventDefault();
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              const targetIndex = event.clientY < rect.top + rect.height / 2 ? index : index + 1;
              setActiveInsertion(`${column.id}:${targetIndex}`);
              event.dataTransfer.dropEffect = blockDropEffect(event.dataTransfer, drag);
              return;
            }
            // Preview-oriented blocks still accept useful dynamic drops directly.
            // HTML appends any value to source; an Image block accepts Image values.
            if ((block.type === "html" || block.type === "image") && hasDynamicValueDragData(event.dataTransfer)) {
              const activeDynamic = getActiveDynamicValueDrag();
              if (block.type === "image" && activeDynamic && activeDynamic.kind !== "image") return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = "copy";
              setDynamicDropBlockId(block.id);
            }
          }}
          onDragLeave={(event) => {
            if (dynamicDropBlockId !== block.id) return;
            const related = event.relatedTarget as Node | null;
            if (!related || !event.currentTarget.contains(related)) setDynamicDropBlockId(undefined);
          }}
          onDrop={(event) => {
            if (disabled) return;
            const drag = readBlockDrag(event.dataTransfer) ?? activeBlockDragRef.current;
            if (drag) {
              event.preventDefault();
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              const targetIndex = event.clientY < rect.top + rect.height / 2 ? index : index + 1;
              insertDraggedBlock(drag, row.id, column.id, targetIndex);
              return;
            }
            if ((block.type === "html" || block.type === "image") && hasDynamicValueDragData(event.dataTransfer)) {
              const payload = readDynamicValueDrag(event);
              const definition = payload ? definitions.find(
                (candidate) => candidate.key.toLocaleLowerCase() === payload.key.toLocaleLowerCase(),
              ) : undefined;
              event.preventDefault();
              event.stopPropagation();
              setDynamicDropBlockId(undefined);
              if (!definition) return;

              if (block.type === "html") {
                updateBlock(block.id, (current) => current.type === "html"
                  ? { ...current, html: `${current.html}${current.html && !/\s$/.test(current.html) ? " " : ""}${tokenFor(definition)}` }
                  : current);
                selectBlock(block.id);
                setSidePaneMode("settings");
                return;
              }

              if (block.type === "image" && definition.kind === "image") {
                updateBlock(block.id, (current) => current.type === "image"
                  ? {
                    ...current,
                    src: tokenFor(definition),
                    alt: current.alt.trim() || definition.displayName,
                  }
                  : current);
                selectBlock(block.id);
                setSidePaneMode("settings");
              }
            }
          }}
          onMouseDown={(event) => {
            // Let ProseMirror own pointer selection inside editable text. Selecting
            // the block here would rerender on the initial mouse-down and could
            // interrupt the browser's drag-to-highlight gesture.
            const target = event.target as HTMLElement;
            if (!target.closest('[contenteditable="true"]')) selectBlock(block.id);
          }}
        >
          <div className="landen-email-body-editor__block-controls">
            <button
              type="button"
              className="landen-email-body-editor__drag-handle"
              title="Drag to move this block"
              aria-label="Drag to move this block"
              draggable={!disabled}
              disabled={disabled}
              onDragStart={(event) => beginBlockDrag(event.dataTransfer, {
                source: "canvas",
                blockId: block.id,
                rowId: row.id,
                columnId: column.id,
                index,
              }, `Move ${block.type}`)}
              onDragEnd={endBlockDrag}
            >
              Move
            </button>
            <span>{block.type === "html" ? "HTML" : block.type.charAt(0).toLocaleUpperCase() + block.type.slice(1)}</span>
            <div>
              <button type="button" title="Move up" disabled={disabled || index === 0} onClick={() => nudgeBlock(block, -1)}>Up</button>
              <button type="button" title="Move down" disabled={disabled || index === column.blocks.length - 1} onClick={() => nudgeBlock(block, 1)}>Down</button>
              <button type="button" title="Duplicate" disabled={disabled} onClick={() => duplicateBlock(block)}>Duplicate</button>
              <button type="button" title="Delete" disabled={disabled} onClick={() => deleteBlock(block.id)}>Delete</button>
            </div>
          </div>
          <div
            className="landen-email-body-editor__block-content"
            style={{ padding: `${authoringPx(block.padding.top)}px ${authoringPx(block.padding.right)}px ${authoringPx(block.padding.bottom)}px ${authoringPx(block.padding.left)}px` }}
          >
            {renderBlockContent(block)}
          </div>
        </article>
      </React.Fragment>
    );
  };

  const renderColumn = (row: EmailRow, column: EmailColumn, columnIndex: number): React.ReactNode => (
    <div
      key={column.id}
      className={`landen-email-body-editor__column${selectedColumnId === column.id ? " is-selected" : ""}${dynamicDropColumnId === column.id ? " is-dynamic-drop" : ""}`}
      style={{
        backgroundColor: column.backgroundColor ?? undefined,
        padding: `${authoringPx(column.padding.top)}px ${authoringPx(column.padding.right)}px ${authoringPx(column.padding.bottom)}px ${authoringPx(column.padding.left)}px`,
        verticalAlign: column.verticalAlign,
        width: `${column.width}%`,
      }}
      data-column-id={column.id}
      onMouseDown={(event) => {
        // Never update column selection from inside an actual editor/control.
        // A state update during the initial contenteditable mousedown can cause
        // the browser to lose the caret before ProseMirror receives the click.
        const target = event.target as HTMLElement;
        if (target.closest('[contenteditable="true"], input, textarea, select, button, a, [role="button"]')) return;
        setSelectedColumnId((current) => current === column.id ? current : column.id);
        if (column.blocks.length === 0) {
          activeEditorRef.current = undefined;
          setSelectedBlockId(undefined);
        }
      }}
      onDragOver={(event) => {
        if (column.blocks.length !== 0) return;
        const blockDrag = activeBlockDragRef.current;
        if (blockDrag || hasBlockDrag(event.dataTransfer)) {
          event.preventDefault();
          event.stopPropagation();
          setActiveInsertion(`${column.id}:0`);
          event.dataTransfer.dropEffect = blockDropEffect(event.dataTransfer, blockDrag);
          return;
        }
        if (hasDynamicValueDragData(event.dataTransfer)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDynamicDropColumnId(column.id);
        }
      }}
      onDragLeave={(event) => {
        if (dynamicDropColumnId !== column.id) return;
        const related = event.relatedTarget as Node | null;
        if (!related || !event.currentTarget.contains(related)) setDynamicDropColumnId(undefined);
      }}
      onDrop={(event) => {
        if (column.blocks.length !== 0) return;
        const drag = readBlockDrag(event.dataTransfer) ?? activeBlockDragRef.current;
        if (drag) {
          event.preventDefault();
          event.stopPropagation();
          insertDraggedBlock(drag, row.id, column.id, 0);
          return;
        }
        handleEmptyColumnDrop(event, row, column);
      }}
    >
      <span className="landen-email-body-editor__column-label">Column {columnIndex + 1}</span>
      {column.blocks.length > 0 ? column.blocks.map((block, index) => renderBlock(block, row, column, index)) : (
        <div className="landen-email-body-editor__empty-column">
          <strong>Drop content here</strong>
          <small>Drop a block or a personalized value.</small>
        </div>
      )}
      <InsertionZone
        disabled={disabled}
        active={activeInsertion === `${column.id}:${column.blocks.length}`}
        drag={activeBlockDrag}
        onActiveChange={(active) => setActiveInsertion(active ? `${column.id}:${column.blocks.length}` : "")}
        onInsert={(drag) => insertDraggedBlock(drag, row.id, column.id, column.blocks.length)}
      />
    </div>
  );

  const renderRow = (row: EmailRow, rowIndex: number): React.ReactNode => (
    <section
      key={row.id}
      className="landen-email-body-editor__row"
      data-row-id={row.id}
      style={{
        backgroundColor: row.backgroundColor ?? normalizedDesign.settings.backgroundColor,
        padding: `${authoringPx(row.padding.top)}px ${authoringPx(row.padding.right)}px ${authoringPx(row.padding.bottom)}px ${authoringPx(row.padding.left)}px`,
      }}
    >
      <div className="landen-email-body-editor__row-controls">
        <span>Row {rowIndex + 1} / {row.columns.length} {row.columns.length === 1 ? "column" : "columns"}</span>
        <div>
          <button type="button" title="Move row up" disabled={disabled || rowIndex === 0} onClick={() => moveRow(row.id, -1)}>Up</button>
          <button type="button" title="Move row down" disabled={disabled || rowIndex === normalizedDesign.rows.length - 1} onClick={() => moveRow(row.id, 1)}>Down</button>
          <button type="button" title="Duplicate row" disabled={disabled} onClick={() => duplicateRow(row)}>Duplicate</button>
          <button type="button" title="Delete row" disabled={disabled} onClick={() => deleteRow(row.id)}>Delete</button>
        </div>
      </div>
      <div
        className="landen-email-body-editor__columns"
        style={{ backgroundColor: row.contentBackgroundColor ?? normalizedDesign.settings.contentBackgroundColor }}
      >
        {row.columns.map((column, columnIndex) => renderColumn(row, column, columnIndex))}
      </div>
    </section>
  );

  const renderAtomicInspector = (
    block: EmailBlock,
    field: string,
    label: string,
    value: string,
    multiline: boolean,
    placeholder: string,
    apply: (current: EmailBlock, value: string) => EmailBlock,
  ): React.ReactNode => {
    const key = `atomic:${block.id}:${field}`;
    return (
      <InspectorField label={label}>
        <AtomicTokenInput
          ref={(instance) => setAtomicRef(key, instance)}
          value={value}
          definitions={definitions}
          disabled={disabled}
          multiline={multiline}
          placeholder={placeholder}
          ariaLabel={label}
          className="landen-email-body-editor__atomic-input"
          onFocus={() => markAtomicActive(key)}
          onChange={(next) => updateBlock(block.id, (current) => apply(current, next))}
        />
      </InspectorField>
    );
  };

  const renderBlockInspector = (block: EmailBlock): React.ReactNode => {
    const common = (
      <SpacingFields
        value={block.padding}
        disabled={disabled}
        onChange={(padding) => updateBlock(block.id, (current) => ({ ...current, padding }))}
      />
    );

    if (block.type === "paragraph") {
      return (
        <>
          <AlignmentField value={block.align} disabled={disabled} onChange={(align) => updateBlock(block.id, (current) => current.type === "paragraph" ? { ...current, align } : current)} />
          <ColorField label="Text color" value={block.color} disabled={disabled} onChange={(color) => updateBlock(block.id, (current) => current.type === "paragraph" ? { ...current, color } : current)} />
          <NumberField label="Font size" value={block.fontSize} minimum={8} maximum={96} disabled={disabled} suffix="px" onChange={(fontSize) => updateBlock(block.id, (current) => current.type === "paragraph" ? { ...current, fontSize } : current)} />
          <NumberField label="Line height" value={block.lineHeight} minimum={0.8} maximum={3} step={0.1} disabled={disabled} onChange={(lineHeight) => updateBlock(block.id, (current) => current.type === "paragraph" ? { ...current, lineHeight } : current)} />
          {common}
        </>
      );
    }

    if (block.type === "heading") {
      return (
        <>
          <InspectorField label="Heading level">
            <select
              value={block.level}
              disabled={disabled}
              onChange={(event) => {
                const level = clampNumber(event.currentTarget.value, block.level, 1, 6) as 1 | 2 | 3 | 4 | 5 | 6;
                updateBlock(block.id, (current) => current.type === "heading" ? {
                  ...current,
                  level,
                  content: withHeadingLevel(current.content, level),
                  htmlFallback: undefined,
                } : current);
              }}
            >
              {[1, 2, 3, 4, 5, 6].map((level) => <option key={level} value={level}>Heading {level}</option>)}
            </select>
          </InspectorField>
          <AlignmentField value={block.align} disabled={disabled} onChange={(align) => updateBlock(block.id, (current) => current.type === "heading" ? { ...current, align } : current)} />
          <ColorField label="Text color" value={block.color} disabled={disabled} onChange={(color) => updateBlock(block.id, (current) => current.type === "heading" ? { ...current, color } : current)} />
          <NumberField label="Font size" value={block.fontSize} minimum={10} maximum={120} disabled={disabled} suffix="px" onChange={(fontSize) => updateBlock(block.id, (current) => current.type === "heading" ? { ...current, fontSize } : current)} />
          <NumberField label="Line height" value={block.lineHeight} minimum={0.8} maximum={3} step={0.1} disabled={disabled} onChange={(lineHeight) => updateBlock(block.id, (current) => current.type === "heading" ? { ...current, lineHeight } : current)} />
          {common}
        </>
      );
    }

    if (block.type === "button") {
      return (
        <>
          {renderAtomicInspector(block, "href", "Link URL", block.href, false, "https:// or a personalized value", (current, href) => current.type === "button" ? { ...current, href } : current)}
          <AlignmentField value={block.align} disabled={disabled} onChange={(align) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, align } : current)} />
          <ColorField label="Text color" value={block.color} disabled={disabled} onChange={(color) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, color } : current)} />
          <ColorField label="Button color" value={block.backgroundColor} disabled={disabled} onChange={(backgroundColor) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, backgroundColor } : current)} />
          <ColorField label="Border color" value={block.borderColor} disabled={disabled} onChange={(borderColor) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, borderColor } : current)} />
          <NumberField label="Font size" value={block.fontSize} minimum={8} maximum={72} disabled={disabled} suffix="px" onChange={(fontSize) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, fontSize } : current)} />
          <NumberField label="Corner radius" value={block.borderRadius} minimum={0} maximum={80} disabled={disabled} suffix="px" onChange={(borderRadius) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, borderRadius } : current)} />
          <NumberField label="Border width" value={block.borderWidth} minimum={0} maximum={12} disabled={disabled} suffix="px" onChange={(borderWidth) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, borderWidth } : current)} />
          <NumberField label="Horizontal padding" value={block.horizontalPadding} minimum={0} maximum={100} disabled={disabled} suffix="px" onChange={(horizontalPadding) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, horizontalPadding } : current)} />
          <NumberField label="Vertical padding" value={block.verticalPadding} minimum={0} maximum={80} disabled={disabled} suffix="px" onChange={(verticalPadding) => updateBlock(block.id, (current) => current.type === "button" ? { ...current, verticalPadding } : current)} />
          {common}
        </>
      );
    }

    if (block.type === "image") {
      return (
        <>
          {renderAtomicInspector(block, "src", "Image source", block.src, false, "https:// or a personalized image", (current, src) => current.type === "image" ? { ...current, src } : current)}
          {renderAtomicInspector(block, "alt", "Alternative text", block.alt, false, "Describe the image", (current, alt) => current.type === "image" ? { ...current, alt } : current)}
          {renderAtomicInspector(block, "href", "Link URL", block.href, false, "Optional destination", (current, href) => current.type === "image" ? { ...current, href } : current)}
          <AlignmentField value={block.align} disabled={disabled} onChange={(align) => updateBlock(block.id, (current) => current.type === "image" ? { ...current, align } : current)} />
          <NumberField label="Image width" value={block.width} minimum={1} maximum={2400} disabled={disabled} suffix="px" onChange={(width) => updateBlock(block.id, (current) => current.type === "image" ? { ...current, width } : current)} />
          {common}
        </>
      );
    }

    if (block.type === "divider") {
      return (
        <>
          <AlignmentField value={block.align} disabled={disabled} onChange={(align) => updateBlock(block.id, (current) => current.type === "divider" ? { ...current, align } : current)} />
          <ColorField label="Line color" value={block.color} disabled={disabled} onChange={(color) => updateBlock(block.id, (current) => current.type === "divider" ? { ...current, color } : current)} />
          <NumberField label="Width" value={block.width} minimum={1} maximum={100} disabled={disabled} suffix="%" onChange={(width) => updateBlock(block.id, (current) => current.type === "divider" ? { ...current, width } : current)} />
          <NumberField label="Thickness" value={block.thickness} minimum={1} maximum={20} disabled={disabled} suffix="px" onChange={(thickness) => updateBlock(block.id, (current) => current.type === "divider" ? { ...current, thickness } : current)} />
          <InspectorField label="Line style">
            <select
              value={block.style}
              disabled={disabled}
              onChange={(event) => {
                const style = event.currentTarget.value as "solid" | "dashed" | "dotted";
                updateBlock(block.id, (current) => current.type === "divider" ? { ...current, style } : current);
              }}
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </InspectorField>
          {common}
        </>
      );
    }

    if (block.type === "spacer") {
      return (
        <>
          <NumberField label="Height" value={block.height} minimum={0} maximum={600} disabled={disabled} suffix="px" onChange={(height) => updateBlock(block.id, (current) => current.type === "spacer" ? { ...current, height } : current)} />
          {common}
        </>
      );
    }

    const htmlKey = `atomic:${block.id}:html`;
    return (
      <>
        <div className="landen-email-body-editor__html-source">
          <div className="landen-email-body-editor__html-source-header">
            <div>
              <strong>HTML source</strong>
              <small>This is the only editable HTML surface. The canvas shows the rendered result.</small>
            </div>
            <span>Source</span>
          </div>
          <AtomicTokenInput
            ref={(instance) => setAtomicRef(htmlKey, instance)}
            value={block.html}
            definitions={definitions}
            disabled={disabled}
            multiline
            placeholder="<p>Your HTML</p>"
            ariaLabel="HTML source"
            className="landen-email-body-editor__atomic-input landen-email-body-editor__html-source-input"
            onFocus={() => markAtomicActive(htmlKey)}
            onChange={(html) => updateBlock(block.id, (current) => current.type === "html" ? { ...current, html } : current)}
          />
        </div>
        {common}
      </>
    );
  };

  const selectedRow = selectedLocation
    ? normalizedDesign.rows[selectedLocation.rowIndex]
    : selectedColumnRow;
  const selectedRichBlock = selectedBlock && (
    selectedBlock.type === "paragraph"
    || selectedBlock.type === "heading"
    || selectedBlock.type === "button"
  ) ? selectedBlock : undefined;
  const selectedRichLabel = selectedRichBlock?.type === "paragraph"
    ? "Text"
    : selectedRichBlock?.type === "heading"
      ? "Heading"
      : selectedRichBlock?.type === "button"
        ? "Button"
        : "Text";
  const selectedRichEditor = selectedRichBlock
    ? richEditorsRef.current.get(`rich:${selectedRichBlock.id}`)?.getEditor() ?? null
    : null;

  return (
    <div className={`landen-email-body-editor${disabled ? " is-disabled" : ""}${activeBlockDrag ? " is-block-dragging" : ""}`}>
      <aside className="landen-email-body-editor__palette" aria-label="Email content tools">
        <header>
          <span className="landen-email-body-editor__eyebrow">Build</span>
          <h3>Content</h3>
          <p>Click or drag a block into the email.</p>
        </header>
        <div className="landen-email-body-editor__palette-grid">
          {BLOCK_PALETTE.map((item) => (
            <button
              key={item.type}
              type="button"
              className={`landen-email-body-editor__palette-item is-${item.type}${activeBlockDrag?.source === "palette" && activeBlockDrag.type === item.type ? " is-dragging" : ""}`}
              draggable={!disabled}
              disabled={disabled}
              title={item.description}
              onDragStart={(event) => beginBlockDrag(event.dataTransfer, { source: "palette", type: item.type }, `Add ${item.label}`)}
              onDragEnd={endBlockDrag}
              onClick={() => {
                if (suppressPaletteClickRef.current) {
                  suppressPaletteClickRef.current = false;
                  return;
                }
                addBlock(item.type);
              }}
            >
              <span aria-hidden="true">{item.type === "image" ? "IMG" : item.type === "html" ? "<>" : item.label.charAt(0)}</span>
              <strong>{item.label}</strong>
              <small>{item.description}</small>
            </button>
          ))}
        </div>
        <div className="landen-email-body-editor__row-picker">
          <h4>Layout rows</h4>
          <p>Add a row after the current selection.</p>
          <div>
            {[1, 2, 3].map((count) => (
              <button key={count} type="button" disabled={disabled} onClick={() => addRow(count)}>
                <span aria-hidden="true">{Array.from({ length: count }, (_, index) => <i key={index} />)}</span>
                {count} {count === 1 ? "column" : "columns"}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <main className="landen-email-body-editor__stage" aria-label="Email body canvas">
        <div className="landen-email-body-editor__stage-toolbar">
          <div className="landen-email-body-editor__stage-title">
            <strong>Email body</strong>
            <small>{normalizedDesign.settings.contentWidth}px delivery width · enlarged authoring canvas</small>
          </div>
          <div className="landen-email-body-editor__stage-actions">
            <span className="landen-email-body-editor__drag-hint">Drag a block anywhere over another block, then drop above or below it.</span>
          </div>
        </div>

        <div className={`landen-email-body-editor__format-dock${selectedRichBlock ? " is-active" : ""}`}>
          <div className="landen-email-body-editor__format-dock-context" aria-hidden={!selectedRichBlock}>
            <span>Editing</span>
            <strong>{selectedRichLabel}</strong>
            <small>Select text, then format it. Dynamic values stay inline with the surrounding type.</small>
          </div>
          <div
            className="landen-email-body-editor__format-dock-host"
            data-toolbar-revision={richToolbarRevision}
          >
            {selectedRichBlock ? (
              <TiptapFormattingToolbar
                editor={selectedRichEditor}
                variant={selectedRichBlock.type === "heading" ? "heading" : selectedRichBlock.type}
                disabled={disabled}
              />
            ) : null}
          </div>
        </div>

        <div
          className="landen-email-body-editor__canvas"
          style={{
            backgroundColor: normalizedDesign.settings.backgroundColor,
            color: normalizedDesign.settings.textColor,
            fontFamily: normalizedDesign.settings.fontFamily,
          }}
        >
          <div
            className="landen-email-body-editor__canvas-sheet"
            style={{
              width: `${authoringPx(normalizedDesign.settings.contentWidth)}px`,
              maxWidth: "none",
            }}
          >
            {normalizedDesign.rows.map(renderRow)}
          </div>
        </div>
      </main>

      <aside className="landen-email-body-editor__inspector landen-email-body-editor__sidepane" aria-label="Email authoring side pane">
        <div className="landen-email-body-editor__sidepane-tabs" role="tablist" aria-label="Email authoring tools">
          <button
            type="button"
            role="tab"
            aria-selected={sidePaneMode === "settings"}
            className={sidePaneMode === "settings" ? "active" : ""}
            onClick={() => setSidePaneMode("settings")}
          >
            Settings
          </button>
          {sidePanel ? (
            <button
              type="button"
              role="tab"
              aria-selected={sidePaneMode === "dynamic"}
              className={sidePaneMode === "dynamic" ? "active" : ""}
              onClick={() => setSidePaneMode("dynamic")}
            >
              Dynamic content
            </button>
          ) : null}
        </div>

        {sidePaneMode === "dynamic" && sidePanel ? (
          <div className="landen-email-body-editor__dynamic-pane">{sidePanel}</div>
        ) : (
          <div className="landen-email-body-editor__settings-pane">
        <header>
          <span className="landen-email-body-editor__eyebrow">Settings</span>
          <h3>{selectedBlock ? `${selectedBlock.type === "html" ? "HTML" : selectedBlock.type.charAt(0).toLocaleUpperCase() + selectedBlock.type.slice(1)} block` : "Email body"}</h3>
          <p>{selectedBlock ? "This panel stays open while you edit the canvas." : "Select a block to edit its settings."}</p>
        </header>

        {selectedBlock ? (
          <div className="landen-email-body-editor__inspector-section">
            {renderBlockInspector(selectedBlock)}
          </div>
        ) : null}

        {selectedColumn && selectedRow ? (
          <details className="landen-email-body-editor__inspector-group">
            <summary>Column settings</summary>
            <div>
              <InspectorField label="Vertical alignment">
                <select
                  value={selectedColumn.verticalAlign}
                  disabled={disabled}
                  onChange={(event) => {
                    const verticalAlign = event.currentTarget.value as EmailVerticalAlignment;
                    emit(mapColumn(normalizedDesign, selectedRow.id, selectedColumn.id, (column) => ({ ...column, verticalAlign })));
                  }}
                >
                  <option value="top">Top</option>
                  <option value="middle">Middle</option>
                  <option value="bottom">Bottom</option>
                </select>
              </InspectorField>
              <ColorField
                label="Column background"
                value={selectedColumn.backgroundColor ?? normalizedDesign.settings.contentBackgroundColor}
                disabled={disabled}
                onChange={(backgroundColor) => emit(mapColumn(normalizedDesign, selectedRow.id, selectedColumn.id, (column) => ({ ...column, backgroundColor })))}
              />
              <SpacingFields
                value={selectedColumn.padding}
                disabled={disabled}
                onChange={(padding) => emit(mapColumn(normalizedDesign, selectedRow.id, selectedColumn.id, (column) => ({ ...column, padding })))}
              />
            </div>
          </details>
        ) : null}

        {selectedRow ? (
          <details className="landen-email-body-editor__inspector-group">
            <summary>Row settings</summary>
            <div>
              <ColorField label="Outer background" value={selectedRow.backgroundColor ?? normalizedDesign.settings.backgroundColor} disabled={disabled} onChange={(backgroundColor) => updateRow(selectedRow.id, (row) => ({ ...row, backgroundColor }))} />
              <ColorField label="Content background" value={selectedRow.contentBackgroundColor ?? normalizedDesign.settings.contentBackgroundColor} disabled={disabled} onChange={(contentBackgroundColor) => updateRow(selectedRow.id, (row) => ({ ...row, contentBackgroundColor }))} />
              <SpacingFields value={selectedRow.padding} disabled={disabled} onChange={(padding) => updateRow(selectedRow.id, (row) => ({ ...row, padding }))} />
            </div>
          </details>
        ) : null}

        <details className="landen-email-body-editor__inspector-group">
          <summary>Email settings</summary>
          <div>
            <NumberField
              label="Content width"
              value={normalizedDesign.settings.contentWidth}
              minimum={320}
              maximum={1200}
              disabled={disabled}
              suffix="px"
              onChange={(contentWidth) => emit({ ...normalizedDesign, settings: { ...normalizedDesign.settings, contentWidth } })}
            />
            <ColorField label="Page background" value={normalizedDesign.settings.backgroundColor} disabled={disabled} onChange={(backgroundColor) => emit({ ...normalizedDesign, settings: { ...normalizedDesign.settings, backgroundColor } })} />
            <ColorField label="Content background" value={normalizedDesign.settings.contentBackgroundColor} disabled={disabled} onChange={(contentBackgroundColor) => emit({ ...normalizedDesign, settings: { ...normalizedDesign.settings, contentBackgroundColor } })} />
            <ColorField label="Default text" value={normalizedDesign.settings.textColor} disabled={disabled} onChange={(textColor) => emit({ ...normalizedDesign, settings: { ...normalizedDesign.settings, textColor } })} />
            <InspectorField label="Font family">
              <input
                type="text"
                value={normalizedDesign.settings.fontFamily}
                disabled={disabled}
                onChange={(event) => emit({
                  ...normalizedDesign,
                  settings: { ...normalizedDesign.settings, fontFamily: event.currentTarget.value },
                })}
              />
            </InspectorField>
          </div>
        </details>
          </div>
        )}
      </aside>
    </div>
  );
});

EmailBodyEditor.displayName = "EmailBodyEditor";
