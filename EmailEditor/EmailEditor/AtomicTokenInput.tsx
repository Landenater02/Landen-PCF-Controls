import * as React from "react";
import {
  beginDynamicValueDrag,
  endDynamicValueDrag,
  hasDynamicValueDragData,
  readDynamicValueDrag,
} from "./DynamicValueDrag";
import { tokenFor } from "./emailDocument";
import { DynamicContentDefinition } from "./types";

const TOKEN_PATTERN = /{{\s*([a-z][a-z0-9_]*)\s*}}/gi;

export interface AtomicTokenInputHandle {
  insertDynamic: (definition: DynamicContentDefinition) => boolean;
  focus: () => void;
}

export interface AtomicTokenInputProps {
  value: string;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  multiline: boolean;
  placeholder: string;
  ariaLabel: string;
  className?: string;
  acceptDefinition?: (definition: DynamicContentDefinition) => boolean;
  onChange: (value: string) => void;
  onFocus?: React.FocusEventHandler<HTMLDivElement>;
  onBlur?: React.FocusEventHandler<HTMLDivElement>;
}

function normalizeValue(value: string, multiline: boolean): string {
  const normalized = value.replace(/\r\n?/g, "\n");
  return multiline ? normalized : normalized.replace(/\n+/g, " ");
}

function definitionsByKey(
  definitions: DynamicContentDefinition[],
): Map<string, DynamicContentDefinition> {
  return new Map(definitions.map((definition) => [definition.key.toLocaleLowerCase(), definition]));
}

function isDynamicPill(node: Node | null): node is HTMLElement {
  return node instanceof HTMLElement && Boolean(node.dataset.landenDynamicKey);
}

export function createAtomicDynamicPill(
  document: Document,
  key: string,
  definition?: DynamicContentDefinition,
): HTMLSpanElement {
  const canonicalKey = definition?.key || key;
  const pill = document.createElement("span");
  pill.className = `landen-inline-dynamic-pill${definition ? "" : " landen-inline-dynamic-pill--unknown"}`;
  pill.dataset.landenDynamicKey = canonicalKey;
  pill.contentEditable = "false";
  pill.draggable = true;
  pill.title = definition?.sourcePath || definition?.displayName || canonicalKey;
  pill.textContent = definition?.displayName || canonicalKey;

  if (definition) {
    pill.addEventListener("dragstart", (event) => {
      if (event.dataTransfer) beginDynamicValueDrag(event.dataTransfer, definition);
    });
    pill.addEventListener("dragend", endDynamicValueDrag);
  }

  return pill;
}

function templateFragment(
  document: Document,
  template: string,
  definitions: DynamicContentDefinition[],
  multiline: boolean,
): DocumentFragment {
  const normalized = normalizeValue(template, multiline);
  const byKey = definitionsByKey(definitions);
  const fragment = document.createDocumentFragment();
  const pattern = new RegExp(TOKEN_PATTERN.source, TOKEN_PATTERN.flags);
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(normalized)) !== null) {
    if (match.index > cursor) {
      fragment.appendChild(document.createTextNode(normalized.slice(cursor, match.index)));
    }
    const matchedKey = match[1];
    const definition = byKey.get(matchedKey.toLocaleLowerCase());
    fragment.appendChild(createAtomicDynamicPill(document, matchedKey, definition));
    cursor = pattern.lastIndex;
  }

  if (cursor < normalized.length) {
    fragment.appendChild(document.createTextNode(normalized.slice(cursor)));
  }
  return fragment;
}

export function renderAtomicTokenValue(
  root: HTMLElement,
  value: string,
  definitions: DynamicContentDefinition[],
  multiline: boolean,
): void {
  root.replaceChildren(templateFragment(root.ownerDocument, value, definitions, multiline));
}

const BLOCK_ELEMENTS = new Set(["ADDRESS", "ARTICLE", "BLOCKQUOTE", "DIV", "LI", "P", "PRE"]);

/** Convert the authoring DOM to the stable storage contract. Pill presentation
 * never leaks into the value: every pill becomes exactly `{{key}}`. */
export function serializeAtomicTokenValue(root: HTMLElement, multiline: boolean): string {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (!(node instanceof HTMLElement)) return "";

    const dynamicKey = node.dataset.landenDynamicKey;
    if (dynamicKey) return tokenFor(dynamicKey);
    if (node.tagName === "BR") return multiline ? "\n" : " ";

    let value = Array.from(node.childNodes).map(walk).join("");
    if (!multiline) return value;

    // Enter is handled explicitly below, but some embedded browsers still wrap
    // composition input in block elements. Preserve that visual line boundary.
    if (BLOCK_ELEMENTS.has(node.tagName) && node !== root && node.nextSibling && !value.endsWith("\n")) {
      value += "\n";
    }
    return value;
  };

  return normalizeValue(Array.from(root.childNodes).map(walk).join(""), multiline);
}

function rangeBelongsTo(root: HTMLElement, range: Range): boolean {
  return root === range.commonAncestorContainer || root.contains(range.commonAncestorContainer);
}

function rangeAtPoint(root: HTMLElement, clientX: number, clientY: number): Range | undefined {
  const document = root.ownerDocument as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const legacy = document.caretRangeFromPoint?.(clientX, clientY);
  if (legacy && rangeBelongsTo(root, legacy)) return legacy;

  const position = document.caretPositionFromPoint?.(clientX, clientY);
  if (!position) return undefined;
  const range = document.createRange();
  range.setStart(position.offsetNode, position.offset);
  range.collapse(true);
  return rangeBelongsTo(root, range) ? range : undefined;
}

function pillContaining(node: Node, root: HTMLElement): HTMLElement | undefined {
  const element = node.nodeType === Node.ELEMENT_NODE
    ? node as Element
    : node.parentElement;
  const pill = element?.closest<HTMLElement>("[data-landen-dynamic-key]");
  return pill && root.contains(pill) ? pill : undefined;
}

function safeInsertionRange(
  root: HTMLElement,
  requested?: Range,
  pointX?: number,
): Range {
  const document = root.ownerDocument;
  const range = requested && rangeBelongsTo(root, requested)
    ? requested.cloneRange()
    : (() => {
      const fallback = document.createRange();
      fallback.selectNodeContents(root);
      fallback.collapse(false);
      return fallback;
    })();

  const pill = pillContaining(range.commonAncestorContainer, root);
  if (pill) {
    const placeBefore = pointX !== undefined && pointX < pill.getBoundingClientRect().left + pill.getBoundingClientRect().width / 2;
    range.selectNode(pill);
    range.collapse(placeBefore);
  }
  return range;
}

function placeCaretAfterInsertedNode(root: HTMLElement, node: Node): void {
  const selection = root.ownerDocument.getSelection();
  if (!selection) return;
  const range = root.ownerDocument.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function insertFragment(root: HTMLElement, fragment: DocumentFragment, requestedRange?: Range, pointX?: number): boolean {
  const lastNode = fragment.lastChild;
  if (!lastNode) return false;
  const range = safeInsertionRange(root, requestedRange, pointX);
  range.deleteContents();
  range.insertNode(fragment);
  placeCaretAfterInsertedNode(root, lastNode);
  return true;
}

function isEmptyText(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && (node.textContent || "").length === 0;
}

function boundaryPill(node: Node, backwards: boolean): HTMLElement | undefined {
  if (isDynamicPill(node)) return node;
  if (node.nodeType === Node.TEXT_NODE) return undefined;
  const children = Array.from(node.childNodes);
  const ordered = backwards ? children.reverse() : children;
  for (const child of ordered) {
    if (isEmptyText(child)) continue;
    return boundaryPill(child, backwards);
  }
  return undefined;
}

function adjacentPill(root: HTMLElement, range: Range, backwards: boolean): HTMLElement | undefined {
  if (!range.collapsed) return undefined;
  let container = range.startContainer;
  let offset = range.startOffset;

  if (container.nodeType === Node.TEXT_NODE) {
    const length = container.textContent?.length || 0;
    if ((backwards && offset > 0) || (!backwards && offset < length)) return undefined;
  } else {
    const children = container.childNodes;
    const candidateIndex = backwards ? offset - 1 : offset;
    if (candidateIndex >= 0 && candidateIndex < children.length) {
      const direct = boundaryPill(children[candidateIndex], backwards);
      if (direct) return direct;
      if (!isEmptyText(children[candidateIndex])) return undefined;
    }
  }

  while (container !== root) {
    const sibling = backwards ? container.previousSibling : container.nextSibling;
    if (sibling) {
      if (isEmptyText(sibling)) {
        container = sibling;
        offset = backwards ? 0 : (sibling.textContent?.length || 0);
        continue;
      }
      return boundaryPill(sibling, backwards);
    }
    const parent = container.parentNode;
    if (!parent || !root.contains(parent)) return undefined;
    container = parent;
    offset = 0;
  }
  return undefined;
}

function removePillAndPlaceCaret(root: HTMLElement, pill: HTMLElement): void {
  const parent = pill.parentNode;
  if (!parent) return;
  const offset = Array.prototype.indexOf.call(parent.childNodes, pill) as number;
  pill.remove();
  const selection = root.ownerDocument.getSelection();
  if (!selection) return;
  const range = root.ownerDocument.createRange();
  range.setStart(parent, Math.max(0, offset));
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function visualDefinitionSignature(definitions: DynamicContentDefinition[]): string {
  return definitions
    .map((definition) => `${definition.key}\u0000${definition.displayName}\u0000${definition.sourcePath}`)
    .join("\u0001");
}

export const AtomicTokenInput = React.forwardRef<AtomicTokenInputHandle, AtomicTokenInputProps>(({
  value,
  definitions,
  disabled,
  multiline,
  placeholder,
  ariaLabel,
  className,
  acceptDefinition,
  onChange,
  onFocus,
  onBlur,
}, forwardedRef) => {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const focusedRef = React.useRef(false);
  const lastSelectionRef = React.useRef<Range>();
  const normalizedValue = normalizeValue(value, multiline);
  const lastLocalValueRef = React.useRef(normalizedValue);
  const lastObservedPropValueRef = React.useRef(normalizedValue);
  const lastVisualSignatureRef = React.useRef<string>();
  const [dragOver, setDragOver] = React.useState(false);
  const visualSignature = visualDefinitionSignature(definitions);

  const definitionIsAccepted = React.useCallback((definition: DynamicContentDefinition): boolean => (
    !acceptDefinition || acceptDefinition(definition)
  ), [acceptDefinition]);

  const rememberSelection = React.useCallback((): void => {
    const root = rootRef.current;
    if (!root) return;
    const selection = root.ownerDocument.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (rangeBelongsTo(root, range)) lastSelectionRef.current = range.cloneRange();
  }, []);

  const emitDomValue = React.useCallback((): void => {
    const root = rootRef.current;
    if (!root) return;
    const next = serializeAtomicTokenValue(root, multiline);
    const changed = next !== lastLocalValueRef.current;
    lastLocalValueRef.current = next;
    lastVisualSignatureRef.current = visualSignature;
    rememberSelection();
    if (changed) onChange(next);
  }, [multiline, onChange, rememberSelection, visualSignature]);

  const currentOrRememberedRange = React.useCallback((): Range | undefined => {
    const root = rootRef.current;
    if (!root) return undefined;
    const selection = root.ownerDocument.getSelection();
    if (selection && selection.rangeCount > 0) {
      const current = selection.getRangeAt(0);
      if (rangeBelongsTo(root, current)) return current;
    }
    const remembered = lastSelectionRef.current;
    return remembered && rangeBelongsTo(root, remembered) ? remembered : undefined;
  }, []);

  const insertDefinition = React.useCallback((
    requestedDefinition: DynamicContentDefinition,
    requestedRange?: Range,
    pointX?: number,
  ): boolean => {
    const root = rootRef.current;
    if (!root || disabled) return false;
    const definition = definitions.find((candidate) => (
      candidate.key.toLocaleLowerCase() === requestedDefinition.key.toLocaleLowerCase()
    ));
    if (!definition || !definitionIsAccepted(definition)) return false;

    root.focus();
    const fragment = root.ownerDocument.createDocumentFragment();
    fragment.appendChild(createAtomicDynamicPill(root.ownerDocument, definition.key, definition));
    const inserted = insertFragment(root, fragment, requestedRange || currentOrRememberedRange(), pointX);
    if (inserted) emitDomValue();
    return inserted;
  }, [currentOrRememberedRange, definitions, definitionIsAccepted, disabled, emitDomValue]);

  React.useImperativeHandle(forwardedRef, () => ({
    focus: (): void => {
      rootRef.current?.focus();
    },
    insertDynamic: (definition: DynamicContentDefinition): boolean => insertDefinition(definition),
  }), [insertDefinition]);

  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const propDidNotAdvance = normalizedValue === lastObservedPropValueRef.current;
    const propEchoesLocalEdit = normalizedValue === lastLocalValueRef.current;
    if (focusedRef.current && (propDidNotAdvance || propEchoesLocalEdit)) {
      lastObservedPropValueRef.current = normalizedValue;
      return;
    }

    const domAlreadyMatches = serializeAtomicTokenValue(root, multiline) === normalizedValue;
    const visualsAlreadyMatch = lastVisualSignatureRef.current === visualSignature;
    if (!domAlreadyMatches || !visualsAlreadyMatch) {
      renderAtomicTokenValue(root, normalizedValue, definitions, multiline);
    }
    lastLocalValueRef.current = normalizedValue;
    lastObservedPropValueRef.current = normalizedValue;
    lastVisualSignatureRef.current = visualSignature;
  }, [definitions, multiline, normalizedValue, visualSignature]);

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    event.preventDefault();
    const plainText = normalizeValue(event.clipboardData.getData("text/plain"), multiline);
    const root = rootRef.current;
    if (!root || !plainText) return;
    const fragment = templateFragment(root.ownerDocument, plainText, definitions, multiline);
    if (insertFragment(root, fragment, currentOrRememberedRange())) emitDomValue();
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    setDragOver(false);
    const recognized = hasDynamicValueDragData(event.dataTransfer);
    const payload = readDynamicValueDrag(event);
    if (!recognized && !payload) return;
    // Once this is identified as one of our drags, always consume it. Letting a
    // rejected/undecodable value fall through makes the browser insert the
    // plain-text or HTML fallback into the field.
    event.preventDefault();
    event.stopPropagation();
    if (!payload || disabled) return;
    const definition = definitions.find((candidate) => (
      candidate.key.toLocaleLowerCase() === payload.key.toLocaleLowerCase()
    ));
    if (!definition || !definitionIsAccepted(definition)) return;
    const root = rootRef.current;
    const dropRange = root ? rangeAtPoint(root, event.clientX, event.clientY) : undefined;
    insertDefinition(definition, dropRange, event.clientX);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || (event.nativeEvent as KeyboardEvent).isComposing) return;
    const root = rootRef.current;
    if (!root) return;

    if (event.key === "Enter") {
      event.preventDefault();
      if (!multiline) return;
      const fragment = root.ownerDocument.createDocumentFragment();
      fragment.appendChild(root.ownerDocument.createTextNode("\n"));
      if (insertFragment(root, fragment, currentOrRememberedRange())) emitDomValue();
      return;
    }

    if (event.key !== "Backspace" && event.key !== "Delete") return;
    const selection = root.ownerDocument.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!rangeBelongsTo(root, range)) return;
    const pill = adjacentPill(root, range, event.key === "Backspace");
    if (!pill) return;

    event.preventDefault();
    removePillAndPlaceCaret(root, pill);
    emitDomValue();
  };

  const classes = [
    "landen-dynamic-text-editor",
    disabled ? "landen-dynamic-text-editor--disabled" : "",
    dragOver ? "landen-dynamic-text-editor--dragover" : "",
    className || "",
  ].filter(Boolean).join(" ");

  return (
    <div
      ref={rootRef}
      className={classes}
      role="textbox"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      aria-multiline={multiline}
      contentEditable={!disabled}
      suppressContentEditableWarning
      data-placeholder={placeholder}
      spellCheck
      style={{ whiteSpace: multiline ? "pre-wrap" : "nowrap" }}
      onFocus={(event) => {
        focusedRef.current = true;
        rememberSelection();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        focusedRef.current = false;
        emitDomValue();
        setDragOver(false);
        onBlur?.(event);
      }}
      onInput={emitDomValue}
      onKeyDown={handleKeyDown}
      onKeyUp={rememberSelection}
      onMouseUp={rememberSelection}
      onPaste={handlePaste}
      onDragEnter={(event) => {
        if (!disabled && hasDynamicValueDragData(event.dataTransfer)) {
          event.preventDefault();
          setDragOver(true);
        }
      }}
      onDragOver={(event) => {
        if (!disabled && hasDynamicValueDragData(event.dataTransfer)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        const related = event.relatedTarget;
        if (!(related instanceof Node) || !event.currentTarget.contains(related)) setDragOver(false);
      }}
      onDrop={handleDrop}
    />
  );
});

AtomicTokenInput.displayName = "AtomicTokenInput";
