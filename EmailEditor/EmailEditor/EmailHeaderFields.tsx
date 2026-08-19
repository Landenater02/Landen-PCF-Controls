import * as React from "react";
import {
  beginDynamicValueDrag,
  endDynamicValueDrag,
  hasDynamicValueDragData,
  readDynamicValueDrag,
} from "./DynamicValueDrag";
import { tokenFor } from "./emailDocument";
import {
  CommunicationAuthoringState,
  DynamicContentDefinition,
  RecipientConfiguration,
} from "./types";

export interface EmailHeaderFieldsProps {
  state: CommunicationAuthoringState;
  disabled: boolean;
  onChange: (state: CommunicationAuthoringState) => void;
}

type EditableHeader = "to" | "cc" | "bcc" | "subject";

function recipientTemplate(configuration: RecipientConfiguration): string {
  return configuration.template || "";
}

function definitionByKey(definitions: DynamicContentDefinition[]): Map<string, DynamicContentDefinition> {
  return new Map(definitions.map((definition) => [definition.key.toLocaleLowerCase(), definition]));
}

function serializeEditor(root: HTMLElement): string {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (!(node instanceof HTMLElement)) return "";
    const dynamicKey = node.dataset.landenDynamicKey;
    if (dynamicKey) return tokenFor(dynamicKey);
    if (node.tagName === "BR") return "\n";
    return Array.from(node.childNodes).map(walk).join("");
  };
  return Array.from(root.childNodes).map(walk).join("");
}

function createDynamicPill(definition: DynamicContentDefinition): HTMLSpanElement {
  const pill = document.createElement("span");
  pill.className = "landen-inline-dynamic-pill";
  pill.dataset.landenDynamicKey = definition.key;
  pill.contentEditable = "false";
  pill.draggable = true;
  pill.title = definition.sourcePath || definition.displayName;
  pill.textContent = definition.displayName;
  pill.addEventListener("dragstart", (event) => {
    if (event.dataTransfer) beginDynamicValueDrag(event.dataTransfer, definition);
  });
  pill.addEventListener("dragend", endDynamicValueDrag);
  return pill;
}

function renderTemplate(root: HTMLElement, template: string, definitions: DynamicContentDefinition[]): void {
  const byKey = definitionByKey(definitions);
  const tokenPattern = /{{\s*([a-z][a-z0-9_]*)\s*}}/gi;
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(template)) !== null) {
    if (match.index > cursor) fragment.appendChild(document.createTextNode(template.slice(cursor, match.index)));
    const key = match[1].toLowerCase();
    const definition = byKey.get(key);
    if (definition) {
      fragment.appendChild(createDynamicPill(definition));
    } else {
      const unknown = document.createElement("span");
      unknown.className = "landen-inline-dynamic-pill landen-inline-dynamic-pill--unknown";
      unknown.dataset.landenDynamicKey = key;
      unknown.contentEditable = "false";
      unknown.textContent = "Unavailable dynamic value";
      fragment.appendChild(unknown);
    }
    cursor = tokenPattern.lastIndex;
  }

  if (cursor < template.length) fragment.appendChild(document.createTextNode(template.slice(cursor)));
  root.replaceChildren(fragment);
}

function rangeAtDropPoint(event: React.DragEvent<HTMLElement>): Range | undefined {
  const doc = event.currentTarget.ownerDocument as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  const legacy = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
  if (legacy) return legacy;
  const position = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
  if (!position) return undefined;
  const range = doc.createRange();
  range.setStart(position.offsetNode, position.offset);
  range.collapse(true);
  return range;
}

interface DynamicTextEditorProps {
  label: string;
  value: string;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  recipientMode?: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}

const DynamicTextEditor: React.FC<DynamicTextEditorProps> = ({
  label,
  value,
  definitions,
  disabled,
  recipientMode,
  placeholder,
  onChange,
}) => {
  const editorRef = React.useRef<HTMLDivElement>(null);
  const lastLocalValueRef = React.useRef(value);
  const focusedRef = React.useRef(false);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [pickerSearch, setPickerSearch] = React.useState("");
  const [dragOver, setDragOver] = React.useState(false);

  const syncDom = React.useCallback((force = false): void => {
    const root = editorRef.current;
    if (!root) return;
    if (!force && focusedRef.current && value === lastLocalValueRef.current) return;
    renderTemplate(root, value, definitions);
    lastLocalValueRef.current = value;
  }, [definitions, value]);

  React.useLayoutEffect(() => { syncDom(); }, [syncDom]);

  const emit = (): void => {
    const root = editorRef.current;
    if (!root) return;
    const next = serializeEditor(root);
    lastLocalValueRef.current = next;
    onChange(next);
  };

  const insertDefinition = (definition: DynamicContentDefinition, range?: Range): void => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    const selection = root.ownerDocument.getSelection();
    const targetRange = range
      || (selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : undefined)
      || (() => {
        const fallback = root.ownerDocument.createRange();
        fallback.selectNodeContents(root);
        fallback.collapse(false);
        return fallback;
      })();

    if (!root.contains(targetRange.commonAncestorContainer)) {
      targetRange.selectNodeContents(root);
      targetRange.collapse(false);
    }

    if (recipientMode) {
      const before = serializeEditor(root).trimEnd();
      if (before && !/[;,\s]$/.test(before)) {
        targetRange.insertNode(document.createTextNode("; "));
        targetRange.collapse(false);
      }
    }

    const pill = createDynamicPill(definition);
    targetRange.insertNode(pill);
    targetRange.setStartAfter(pill);
    targetRange.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(targetRange);
    emit();
    setPickerOpen(false);
    setPickerSearch("");
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    const recognized = hasDynamicValueDragData(event.dataTransfer);
    const payload = readDynamicValueDrag(event);
    setDragOver(false);
    if (!recognized && !payload) return;
    event.preventDefault();
    event.stopPropagation();
    if (!payload || disabled) return;
    const definition = definitions.find((item) => item.key.toLocaleLowerCase() === payload.key.toLocaleLowerCase());
    if (!definition) return;
    insertDefinition(definition, rangeAtDropPoint(event));
  };

  const visibleDefinitions = definitions.filter((definition) => {
    const needle = pickerSearch.trim().toLocaleLowerCase();
    return !needle || `${definition.displayName} ${definition.sourcePath}`.toLocaleLowerCase().includes(needle);
  });

  return (
    <div className="landen-compose-field__input-row landen-compose-field__input-row--dynamic">
      <div
        ref={editorRef}
        className={`landen-dynamic-text-editor${dragOver ? " landen-dynamic-text-editor--dragover" : ""}${disabled ? " landen-dynamic-text-editor--disabled" : ""}`}
        role="textbox"
        aria-label={label}
        aria-disabled={disabled}
        contentEditable={!disabled}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onFocus={() => { focusedRef.current = true; }}
        onBlur={() => { focusedRef.current = false; emit(); }}
        onInput={emit}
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
      <button
        type="button"
        className="landen-dynamic-insert-button"
        disabled={disabled || definitions.length === 0}
        title={definitions.length === 0 ? "Set up a dynamic value in Personalize first." : `Insert a personalized value into ${label}`}
        onClick={() => { setPickerOpen((open) => !open); setPickerSearch(""); }}
      >
        <span aria-hidden="true">＋</span> Insert value
      </button>
      {pickerOpen && (
        <div className="landen-compose-token-menu" role="menu" aria-label={`Personalized values for ${label}`}>
          {definitions.length > 6 && (
            <div className="landen-compose-token-menu__search"><span aria-hidden="true">⌕</span><input autoFocus type="search" value={pickerSearch} placeholder="Find a value" onChange={(event) => setPickerSearch(event.target.value)} /></div>
          )}
          {visibleDefinitions.map((definition) => (
            <button type="button" key={definition.id} onClick={() => insertDefinition(definition)}>
              <span>{definition.displayName}</span>
              <small>{definition.sourcePath}</small>
            </button>
          ))}
          {visibleDefinitions.length === 0 && <div className="landen-compose-token-menu__empty">No matches.</div>}
        </div>
      )}
    </div>
  );
};

export const EmailHeaderFields: React.FC<EmailHeaderFieldsProps> = ({ state, disabled, onChange }) => {
  const valueFor = (target: EditableHeader): string => target === "subject" ? state.subject : recipientTemplate(state[target]);

  const setValue = (target: EditableHeader, value: string): void => {
    if (target === "subject") {
      onChange({ ...state, subject: value });
      return;
    }
    onChange({ ...state, [target]: { ...state[target], template: value } });
  };

  const textDefinitions = state.dynamicContent.filter((definition) => definition.kind !== "image");
  const legacyRecipients = (["to", "cc", "bcc"] as const).flatMap((target) =>
    (Array.isArray(state[target].recipients) ? state[target].recipients : [])
      .map((recipient) => ({ target, recipient })));

  const clearLegacyRecipients = (): void => {
    onChange({
      ...state,
      to: { ...state.to, recipients: [] },
      cc: { ...state.cc, recipients: [] },
      bcc: { ...state.bcc, recipients: [] },
    });
  };

  const field = (target: EditableHeader, label: string, placeholder: string, optional = false): React.ReactNode => (
    <div className="landen-compose-field" key={target}>
      <label>{label}{optional && <span className="landen-field-optional">optional</span>}</label>
      <DynamicTextEditor
        label={label}
        value={valueFor(target)}
        definitions={textDefinitions}
        disabled={disabled}
        recipientMode={target === "to" || target === "cc" || target === "bcc"}
        placeholder={placeholder}
        onChange={(next) => setValue(target, next)}
      />
    </div>
  );

  return (
    <section className="landen-compose-headers" aria-label="Email recipients and subject">
      <div className="landen-compose-headers__intro">
        <div>
          <span className="landen-compose-section-number">2A</span>
          <span><strong>Address &amp; subject</strong><small>Type fixed text or insert values from Personalize. Separate multiple email addresses with semicolons.</small></span>
        </div>
        {textDefinitions.length > 0 && <span>{textDefinitions.length} personalized {textDefinitions.length === 1 ? "value" : "values"}</span>}
      </div>
      {legacyRecipients.length > 0 && (
        <div className="landen-legacy-recipient-warning" role="alert">
          <div>
            <strong>Legacy recipient mappings need review</strong>
            <p>
              This email still contains {legacyRecipients.length} hidden record-based {legacyRecipients.length === 1 ? "mapping" : "mappings"}: {legacyRecipients
                .map(({ target, recipient }) => `${target.toLocaleUpperCase()} · ${recipient.displayName}`)
                .join("; ")}.
              {" "}They cannot remain hidden when live delivery is activated.
            </p>
          </div>
          <button type="button" disabled={disabled} onClick={clearLegacyRecipients}>Clear legacy mappings</button>
        </div>
      )}
      {field("to", "Send to", "name@company.com or a personalized value")}
      {field("cc", "Cc", "Optional email address or personalized value", true)}
      {field("bcc", "Bcc", "Optional hidden-copy address or personalized value", true)}
      {field("subject", "Subject", "What should the recipient see in their inbox?")}
    </section>
  );
};
