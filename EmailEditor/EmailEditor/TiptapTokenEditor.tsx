import * as React from "react";
import {
  Editor,
  Extensions,
  generateHTML,
  generateJSON,
  JSONContent,
  mergeAttributes,
  Mark as TiptapMark,
  Node as TiptapNode,
} from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import {
  hasDynamicValueDragData,
  readDynamicValueDrag,
} from "./DynamicValueDrag";
import { DynamicContentDefinition } from "./types";

export type TiptapDocument = JSONContent;
export type TiptapTokenEditorVariant = "paragraph" | "heading" | "button";

export interface TiptapTokenEditorProps {
  value: TiptapDocument;
  definitions: DynamicContentDefinition[];
  disabled?: boolean;
  placeholder?: string;
  variant?: TiptapTokenEditorVariant;
  onChange: (value: TiptapDocument) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Show the editor's local toolbar. EmailBodyEditor uses a shared dock instead. */
  showToolbar?: boolean;
  /** Notifies an external toolbar that marks/selection/focus state changed. */
  onStateChange?: () => void;
}

export interface TiptapTokenEditorHandle {
  insertDynamic: (definition: DynamicContentDefinition) => boolean;
  focus: () => void;
  getEditor: () => Editor | null;
}

interface DynamicTokenAttributes {
  key: string;
  label: string;
  path: string;
  unavailable: boolean;
}

const TOKEN_PATTERN = /{{\s*([a-z][a-z0-9_]*)\s*}}/gi;

function friendlyLabelForKey(key: string): string {
  const withoutPrefix = key.replace(/^dts_/i, "");
  const label = withoutPrefix
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
  return label.length > 0 ? label : key;
}

function firstNonEmpty(...values: (string | null | undefined)[]): string {
  const value = values.find((candidate) => Boolean(candidate?.trim()));
  return value?.trim() ?? "";
}

function tokenAttributes(
  definition: Pick<DynamicContentDefinition, "key" | "displayName" | "sourcePath">,
): DynamicTokenAttributes {
  return {
    key: definition.key.toLowerCase(),
    label: firstNonEmpty(definition.displayName, friendlyLabelForKey(definition.key)),
    path: firstNonEmpty(definition.sourcePath, definition.displayName, definition.key),
    unavailable: false,
  };
}

function legacyElementAttributes(element: HTMLElement): DynamicTokenAttributes | false {
  const rawValue = firstNonEmpty(
    element.getAttribute("data-merge-tag-value"),
    element.getAttribute("data-value"),
    element.getAttribute("data-merge-tag"),
  );
  const valueMatch = /{{\s*([a-z][a-z0-9_]*)\s*}}/i.exec(rawValue);
  const directKey = /^[a-z][a-z0-9_]*$/i.test(rawValue.trim()) ? rawValue.trim() : "";
  const key = firstNonEmpty(element.getAttribute("data-landen-dynamic-key"), valueMatch?.[1], directKey)
    .trim()
    .toLowerCase();
  if (!key) return false;
  const label = firstNonEmpty(
    element.textContent,
    element.getAttribute("data-merge-tag-label"),
    element.getAttribute("data-merge-tag-name"),
    friendlyLabelForKey(key),
  );
  const rawTitle = element.getAttribute("title") ?? "";
  return {
    key,
    label,
    path: /{{\s*[a-z][a-z0-9_]*\s*}}/i.test(rawTitle) ? label : firstNonEmpty(rawTitle, label),
    unavailable: element.classList.contains("landen-inline-dynamic-pill--unknown")
      || element.getAttribute("data-landen-dynamic-unavailable") === "true",
  };
}

/**
 * Lightweight multicolor highlight mark implemented locally so the editor
 * gains highlighting without adding another package/dependency.
 */
export const textHighlight = TiptapMark.create({
  name: "highlight",

  addAttributes() {
    return {
      color: {
        default: "#fff59d",
        parseHTML: (element: HTMLElement) => element.style.backgroundColor
          || element.getAttribute("data-color")
          || "#fff59d",
        renderHTML: (attributes: Record<string, unknown>) => ({
          "data-color": String(attributes.color || "#fff59d"),
          style: `background-color:${String(attributes.color || "#fff59d")};`,
        }),
      },
    };
  },

  parseHTML() {
    return [
      { tag: "mark" },
      {
        style: "background-color",
        getAttrs: (value) => ({ color: String(value || "#fff59d") }),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ["mark", mergeAttributes(HTMLAttributes), 0];
  },
});

/**
 * Inline dynamic values are real ProseMirror atom nodes. Their label is merely
 * authoring metadata; the stable key remains the value used for delivery.
 */
export const dynamicToken = TiptapNode.create({
  name: "dynamicToken",
  inline: true,
  group: "inline",
  // Allow formatting marks to span across a dynamic value. The value stays
  // atomic/edit-safe, but highlight/link/emphasis can visually continue
  // through it just like the surrounding text.
  marks: "_",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      key: { default: "", rendered: false },
      label: { default: "", rendered: false },
      path: { default: "", rendered: false },
      unavailable: { default: false, rendered: false },
    };
  },

  parseHTML() {
    const getAttrs = (element: HTMLElement): DynamicTokenAttributes | false => legacyElementAttributes(element);
    return [
      { tag: "span[data-landen-dynamic-key]", getAttrs },
      { tag: "code[data-landen-dynamic-key]", getAttrs },
      { tag: "code[data-merge-tag-value]", getAttrs },
      { tag: "span[data-merge-tag-value]", getAttrs },
      { tag: "code[data-merge-tag]", getAttrs },
      { tag: "span[data-merge-tag]", getAttrs },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = node.attrs as DynamicTokenAttributes;
    const label = attrs.label || friendlyLabelForKey(attrs.key);
    const unavailable = attrs.unavailable === true;
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class: `landen-inline-dynamic-pill${unavailable ? " landen-inline-dynamic-pill--unknown" : ""}`,
        "data-landen-dynamic-key": attrs.key,
        ...(unavailable ? { "data-landen-dynamic-unavailable": "true" } : {}),
        contenteditable: "false",
        draggable: "true",
        title: unavailable
          ? `Unavailable personalized value: ${label}`
          : firstNonEmpty(attrs.path, label),
      }),
      unavailable ? `Unavailable: ${label}` : label,
    ];
  },

  renderText({ node }) {
    return `{{${String(node.attrs.key ?? "")}}}`;
  },

  addKeyboardShortcuts() {
    const removeAdjacentToken = (backward: boolean): boolean => {
      const { selection } = this.editor.state;
      if (!selection.empty) return false;
      const adjacent = backward ? selection.$from.nodeBefore : selection.$from.nodeAfter;
      if (adjacent?.type.name !== this.name) return false;
      const from = backward ? selection.from - adjacent.nodeSize : selection.from;
      return this.editor.commands.deleteRange({ from, to: from + adjacent.nodeSize });
    };

    return {
      Backspace: () => removeAdjacentToken(true),
      Delete: () => removeAdjacentToken(false),
    };
  },
});

function editorExtensions(): Extensions {
  return [
    StarterKit.configure({
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      link: false,
      trailingNode: false,
      underline: false,
    }),
    Underline,
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
    }),
    TextStyle,
    Color,
    textHighlight,
    dynamicToken,
  ];
}

function emptyDocument(variant: TiptapTokenEditorVariant): TiptapDocument {
  return {
    type: "doc",
    content: [variant === "heading"
      ? { type: "heading", attrs: { level: 2 } }
      : { type: "paragraph" }],
  };
}

function validDocument(value: TiptapDocument | undefined, variant: TiptapTokenEditorVariant): TiptapDocument {
  return value?.type === "doc" ? value : emptyDocument(variant);
}

function definitionMap(definitions: DynamicContentDefinition[]): Map<string, DynamicContentDefinition> {
  return new Map(definitions.map((definition) => [definition.key.toLowerCase(), definition]));
}

/** Adds presentation-only label/path metadata without changing the caller-owned JSON. */
function documentWithDefinitionMetadata(
  value: TiptapDocument,
  definitions: DynamicContentDefinition[],
): TiptapDocument {
  const byKey = definitionMap(definitions);
  const visit = (node: JSONContent): JSONContent => {
    const content = node.content?.map(visit);
    if (node.type !== "dynamicToken") return content ? { ...node, content } : node;
    const current = (node.attrs ?? {}) as Partial<DynamicTokenAttributes>;
    const key = String(current.key ?? "").trim().toLowerCase();
    const definition = byKey.get(key);
    const attrs = definition
      ? tokenAttributes(definition)
      : {
        key,
        label: firstNonEmpty(current.label, friendlyLabelForKey(key)),
        path: firstNonEmpty(current.path, current.label, friendlyLabelForKey(key)),
        unavailable: true,
      };
    return { ...node, attrs, ...(content ? { content } : {}) };
  };
  return visit(value);
}

function normalizeLegacyPills(root: HTMLElement, definitions: DynamicContentDefinition[]): void {
  const byKey = definitionMap(definitions);
  const candidates = Array.from(root.querySelectorAll<HTMLElement>(
    "[data-landen-dynamic-key], [data-merge-tag-value], code[data-merge-tag], span[data-merge-tag], code.mceNonEditable[data-value]",
  ));

  candidates.forEach((element) => {
    const existing = legacyElementAttributes(element);
    if (!existing) return;
    const definition = byKey.get(existing.key);
    const attrs = definition ? tokenAttributes(definition) : existing;
    const pill = root.ownerDocument.createElement("span");
    pill.className = `landen-inline-dynamic-pill${attrs.unavailable ? " landen-inline-dynamic-pill--unknown" : ""}`;
    pill.setAttribute("data-landen-dynamic-key", attrs.key);
    if (attrs.unavailable) pill.setAttribute("data-landen-dynamic-unavailable", "true");
    pill.setAttribute("contenteditable", "false");
    pill.setAttribute("draggable", "true");
    pill.title = attrs.path || attrs.label;
    pill.textContent = attrs.label;
    element.replaceWith(pill);
  });
}

function replaceTextTokens(root: HTMLElement, definitions: DynamicContentDefinition[]): void {
  const byKey = definitionMap(definitions);
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const parent = current.parentElement;
    if (parent
      && !parent.closest("[data-landen-dynamic-key]")
      && parent.tagName !== "SCRIPT"
      && parent.tagName !== "STYLE") {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  textNodes.forEach((textNode) => {
    const value = textNode.data;
    TOKEN_PATTERN.lastIndex = 0;
    if (!TOKEN_PATTERN.test(value)) return;
    TOKEN_PATTERN.lastIndex = 0;
    const fragment = root.ownerDocument.createDocumentFragment();
    let cursor = 0;
    let match: RegExpExecArray | null;
    while ((match = TOKEN_PATTERN.exec(value)) !== null) {
      if (match.index > cursor) fragment.appendChild(root.ownerDocument.createTextNode(value.slice(cursor, match.index)));
      const key = match[1].toLowerCase();
      const definition = byKey.get(key);
      const attrs = definition
        ? tokenAttributes(definition)
        : { key, label: friendlyLabelForKey(key), path: friendlyLabelForKey(key), unavailable: true };
      const pill = root.ownerDocument.createElement("span");
      pill.className = `landen-inline-dynamic-pill${attrs.unavailable ? " landen-inline-dynamic-pill--unknown" : ""}`;
      pill.setAttribute("data-landen-dynamic-key", attrs.key);
      if (attrs.unavailable) pill.setAttribute("data-landen-dynamic-unavailable", "true");
      pill.setAttribute("contenteditable", "false");
      pill.setAttribute("draggable", "true");
      pill.title = attrs.path;
      pill.textContent = attrs.label;
      fragment.appendChild(pill);
      cursor = TOKEN_PATTERN.lastIndex;
    }
    if (cursor < value.length) fragment.appendChild(root.ownerDocument.createTextNode(value.slice(cursor)));
    textNode.replaceWith(fragment);
  });
}

/** Converts legacy Unlayer/custom HTML (including raw {{dts_*}} text) to stable Tiptap JSON. */
export function legacyHtmlToTiptapJson(
  html: string,
  definitions: DynamicContentDefinition[],
  variant: TiptapTokenEditorVariant = "paragraph",
): TiptapDocument {
  if (!html.trim()) return emptyDocument(variant);
  const parsed = new DOMParser().parseFromString(`<div data-landen-import-root="true">${html}</div>`, "text/html");
  const root = parsed.body.querySelector<HTMLElement>("[data-landen-import-root]");
  if (!root) return emptyDocument(variant);
  normalizeLegacyPills(root, definitions);
  replaceTextTokens(root, definitions);
  const generated: unknown = generateJSON(root.innerHTML, editorExtensions());
  const result = generated && typeof generated === "object" && !Array.isArray(generated)
    ? generated as TiptapDocument
    : emptyDocument(variant);

  if (variant === "heading" && result.content) {
    result.content = result.content.map((node: JSONContent) => node.type === "paragraph"
      ? { ...node, type: "heading", attrs: { ...(node.attrs ?? {}), level: 2 } }
      : node);
  }
  return result;
}

/** Produces delivery HTML whose dynamic values remain the unchanged {{dts_*}} contract. */
export function tiptapJsonToRuntimeHtml(value: TiptapDocument): string {
  const html = generateHTML(value, editorExtensions());
  const parsed = new DOMParser().parseFromString(`<div data-landen-export-root="true">${html}</div>`, "text/html");
  const root = parsed.body.querySelector<HTMLElement>("[data-landen-export-root]");
  if (!root) return html;
  root.querySelectorAll<HTMLElement>("[data-landen-dynamic-key]").forEach((pill) => {
    const key = (pill.dataset.landenDynamicKey ?? "").trim();
    if (key) pill.replaceWith(root.ownerDocument.createTextNode(`{{${key}}}`));
  });
  return root.innerHTML;
}

function signature(value: TiptapDocument): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

export interface TiptapFormattingToolbarProps {
  editor: Editor | null;
  variant: TiptapTokenEditorVariant;
  disabled?: boolean;
}

/**
 * Local formatting ribbon shared by standalone editors and EmailBodyEditor.
 * It intentionally follows the simple persistent-toolbar pattern used by
 * mature open-source rich text editors without importing another UI layer.
 */
export const TiptapFormattingToolbar: React.FC<TiptapFormattingToolbarProps> = ({
  editor,
  variant,
  disabled = false,
}) => {
  const run = (command: (instance: Editor) => boolean): void => {
    if (editor && !disabled) command(editor);
  };
  const keepSelection = (event: React.MouseEvent<HTMLButtonElement>): void => event.preventDefault();
  const active = (name: string): boolean => Boolean(editor?.isActive(name));
  const toolbarButton = (
    label: string,
    title: string,
    command: (instance: Editor) => boolean,
    isPressed = false,
  ): React.ReactNode => (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={isPressed}
      disabled={!editor || disabled}
      onMouseDown={keepSelection}
      onClick={() => run(command)}
    >
      {label}
    </button>
  );

  const editLink = (): void => {
    if (!editor || disabled) return;
    const current = String(editor.getAttributes("link").href ?? "");
    const entered = window.prompt("Link URL", current.length > 0 ? current : "https://");
    if (entered === null) return;
    const href = entered.trim();
    if (!href) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  };

  const selectedColor = editor
    ? String(editor.getAttributes("textStyle").color ?? "#000000")
    : "#000000";
  const colorValue = /^#[0-9a-f]{6}$/i.test(selectedColor) ? selectedColor : "#000000";
  const selectedHighlight = editor
    ? String(editor.getAttributes("highlight").color ?? "#fff59d")
    : "#fff59d";
  const highlightValue = /^#[0-9a-f]{6}$/i.test(selectedHighlight) ? selectedHighlight : "#fff59d";

  return (
    <div
      className={`landen-tiptap-token-editor__toolbar landen-tiptap-token-editor__toolbar--${variant}`}
      role="toolbar"
      aria-label={`${variant === "heading" ? "Heading" : variant === "button" ? "Button" : "Text"} formatting`}
    >
      <span className="landen-tiptap-token-editor__toolbar-group is-emphasis" aria-label="Emphasis">
        {toolbarButton("B", "Bold (Ctrl+B)", (instance) => instance.chain().focus().toggleBold().run(), active("bold"))}
        {toolbarButton("I", "Italic (Ctrl+I)", (instance) => instance.chain().focus().toggleItalic().run(), active("italic"))}
        {toolbarButton("U", "Underline (Ctrl+U)", (instance) => instance.chain().focus().toggleUnderline().run(), active("underline"))}
        {toolbarButton("S", "Strikethrough", (instance) => instance.chain().focus().toggleStrike().run(), active("strike"))}
      </span>
      {variant === "paragraph" ? (
        <>
          <span className="landen-tiptap-token-editor__toolbar-divider" aria-hidden="true" />
          <span className="landen-tiptap-token-editor__toolbar-group is-lists" aria-label="Lists">
            {toolbarButton("• List", "Bulleted list", (instance) => instance.chain().focus().toggleBulletList().run(), active("bulletList"))}
            {toolbarButton("1. List", "Numbered list", (instance) => instance.chain().focus().toggleOrderedList().run(), active("orderedList"))}
          </span>
        </>
      ) : null}
      <span className="landen-tiptap-token-editor__toolbar-divider" aria-hidden="true" />
      <span className="landen-tiptap-token-editor__toolbar-group is-insert" aria-label="Link and color">
        <button
          type="button"
          title="Add or edit link"
          aria-label="Add or edit link"
          aria-pressed={active("link")}
          disabled={!editor || disabled}
          onMouseDown={keepSelection}
          onClick={editLink}
        >
          Link
        </button>
        <label className="landen-tiptap-token-editor__color" title="Text color">
          <span>Color</span>
          <input
            type="color"
            value={colorValue}
            disabled={!editor || disabled}
            aria-label="Text color"
            onChange={(event) => run((instance) => instance.chain().focus().setColor(event.target.value).run())}
          />
        </label>
        <button
          type="button"
          title="Highlight yellow"
          aria-label="Highlight yellow"
          aria-pressed={active("highlight")}
          disabled={!editor || disabled}
          onMouseDown={keepSelection}
          onClick={() => run((instance) => instance.chain().focus().setMark("highlight", { color: "#fff59d" }).run())}
        >
          Highlight
        </button>
        <label className="landen-tiptap-token-editor__color landen-tiptap-token-editor__color--highlight" title="Highlight color">
          <span>Fill</span>
          <input
            type="color"
            value={highlightValue}
            disabled={!editor || disabled}
            aria-label="Highlight color"
            onChange={(event) => run((instance) => instance.chain().focus().setMark("highlight", { color: event.target.value }).run())}
          />
        </label>
        <button
          type="button"
          title="Remove highlight"
          aria-label="Remove highlight"
          disabled={!editor || disabled}
          onMouseDown={keepSelection}
          onClick={() => run((instance) => instance.chain().focus().unsetMark("highlight").run())}
        >
          Clear
        </button>
      </span>
      <span className="landen-tiptap-token-editor__toolbar-spacer" aria-hidden="true" />
      <span className="landen-tiptap-token-editor__toolbar-group is-history" aria-label="History">
        {toolbarButton("Undo", "Undo", (instance) => instance.chain().focus().undo().run())}
        {toolbarButton("Redo", "Redo", (instance) => instance.chain().focus().redo().run())}
      </span>
    </div>
  );
};

export const TiptapTokenEditor = React.forwardRef<TiptapTokenEditorHandle, TiptapTokenEditorProps>(({
  value,
  definitions,
  disabled = false,
  placeholder = "",
  variant = "paragraph",
  onChange,
  onFocus,
  onBlur,
  showToolbar = true,
  onStateChange,
}, forwardedRef) => {
  const mountRef = React.useRef<HTMLDivElement>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const definitionsRef = React.useRef(definitions);
  const disabledRef = React.useRef(disabled);
  const variantRef = React.useRef(variant);
  const callbacksRef = React.useRef({ onChange, onFocus, onBlur, onStateChange });
  // Tracks the last document emitted by this editor. This lets the controlled
  // value synchronizer distinguish a parent echo from a genuine external edit
  // and prevents a parent rerender from resetting the caret while typing.
  const lastLocalSignatureRef = React.useRef("");
  const [editorInstance, setEditorInstance] = React.useState<Editor | null>(null);
  const [, setRevision] = React.useState(0);

  definitionsRef.current = definitions;
  disabledRef.current = disabled;
  variantRef.current = variant;
  callbacksRef.current = { onChange, onFocus, onBlur, onStateChange };

  React.useLayoutEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const instance = new Editor({
      element: mount,
      extensions: editorExtensions(),
      content: documentWithDefinitionMetadata(
        validDocument(value, variantRef.current),
        definitionsRef.current,
      ),
      editable: !disabledRef.current,
      injectCSS: false,
      editorProps: {
        attributes: {
          class: `landen-tiptap-token-editor__content landen-tiptap-token-editor__content--${variantRef.current}`,
          role: "textbox",
          "aria-multiline": variantRef.current === "button" ? "false" : "true",
          "aria-placeholder": placeholder,
          "data-placeholder": placeholder,
          spellcheck: "true",
        },
        handleDOMEvents: {
          // Keep ordinary pointer/editing behavior under ProseMirror's control.
          // Only a recognized first-party dynamic-value drag is intercepted.
          dragover: (_view, event) => {
            const dragEvent = event;
            if (!dragEvent.dataTransfer || !hasDynamicValueDragData(dragEvent.dataTransfer)) return false;
            dragEvent.preventDefault();
            dragEvent.dataTransfer.dropEffect = "copy";
            return true;
          },
          drop: (view, event) => {
            const dragEvent = event;
            if (!dragEvent.dataTransfer) return false;
            const payload = readDynamicValueDrag(dragEvent);
            if (!payload) return false;

            dragEvent.preventDefault();
            dragEvent.stopPropagation();
            if (disabledRef.current) return true;

            const definition = definitionsRef.current.find(
              (item) => item.key.toLowerCase() === payload.key.toLowerCase(),
            );
            const attrs = definition ? tokenAttributes(definition) : tokenAttributes({
              key: payload.key,
              displayName: payload.displayName,
              sourcePath: payload.sourcePath,
            });
            const position = view.posAtCoords({ left: dragEvent.clientX, top: dragEvent.clientY })?.pos
              ?? view.state.selection.from;
            const currentEditor = editorRef.current;
            if (!currentEditor) return true;
            currentEditor.chain().focus().insertContentAt(position, {
              type: "dynamicToken",
              attrs,
            }).run();
            return true;
          },
          keydown: (_view, event) => {
            if (variantRef.current !== "button" || event.key !== "Enter") return false;
            event.preventDefault();
            return true;
          },
        },
      },
      onUpdate: ({ editor }) => {
        editor.view.dom.classList.toggle("is-editor-empty", editor.isEmpty);
        const nextValue = editor.getJSON();
        lastLocalSignatureRef.current = signature(nextValue as TiptapDocument);
        callbacksRef.current.onChange(nextValue);
        callbacksRef.current.onStateChange?.();
        setRevision((revision) => revision + 1);
      },
      onSelectionUpdate: () => {
        callbacksRef.current.onStateChange?.();
        setRevision((revision) => revision + 1);
      },
      onFocus: () => {
        callbacksRef.current.onFocus?.();
        callbacksRef.current.onStateChange?.();
      },
      onBlur: () => {
        callbacksRef.current.onBlur?.();
        callbacksRef.current.onStateChange?.();
      },
    });

    editorRef.current = instance;
    instance.view.dom.classList.toggle("is-editor-empty", instance.isEmpty);
    setEditorInstance(instance);
    callbacksRef.current.onStateChange?.();

    return () => {
      editorRef.current = null;
      instance.destroy();
    };
    // The editor is deliberately constructed once. Controlled value, definitions,
    // callbacks, editability, and presentation attributes are synchronized below.
  }, []);

  React.useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const next = documentWithDefinitionMetadata(validDocument(value, variant), definitionsRef.current);
    const nextSignature = signature(next);
    const currentSignature = signature(editor.getJSON());
    // A controlled parent rerender immediately follows every local keystroke.
    // Never call setContent for that echo while focused: doing so can replace
    // the ProseMirror DOM selection/caret and make the editor appear read-only.
    if (editor.isFocused && (nextSignature === lastLocalSignatureRef.current || nextSignature === currentSignature)) return;
    if (currentSignature !== nextSignature) {
      editor.commands.setContent(next, { emitUpdate: false });
      lastLocalSignatureRef.current = nextSignature;
      editor.view.dom.classList.toggle("is-editor-empty", editor.isEmpty);
      setRevision((revision) => revision + 1);
    }
  }, [value, variant]);

  React.useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.setEditable(!disabled, false);
    editor.view.dom.setAttribute("aria-disabled", String(disabled));
  }, [disabled]);

  React.useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.view.dom.setAttribute("data-placeholder", placeholder);
    editor.view.dom.setAttribute("aria-placeholder", placeholder);
    editor.view.dom.classList.remove(
      "landen-tiptap-token-editor__content--paragraph",
      "landen-tiptap-token-editor__content--heading",
      "landen-tiptap-token-editor__content--button",
    );
    editor.view.dom.classList.add("landen-tiptap-token-editor__content", `landen-tiptap-token-editor__content--${variant}`);
    editor.view.dom.classList.toggle("is-editor-empty", editor.isEmpty);
    editor.view.dom.setAttribute("aria-multiline", variant === "button" ? "false" : "true");
  }, [placeholder, variant]);

  React.useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const byKey = definitionMap(definitions);
    let transaction = editor.state.tr;
    editor.state.doc.descendants((node, position) => {
      if (node.type.name !== "dynamicToken") return;
      const current = node.attrs as DynamicTokenAttributes;
      const definition = byKey.get(current.key.toLowerCase());
      const next = definition
        ? tokenAttributes(definition)
        : {
          ...current,
          label: firstNonEmpty(current.label, friendlyLabelForKey(current.key)),
          path: firstNonEmpty(current.path, current.label, friendlyLabelForKey(current.key)),
          unavailable: true,
        };
      if (
        current.label !== next.label
        || current.path !== next.path
        || current.key !== next.key
        || current.unavailable !== next.unavailable
      ) {
        transaction = transaction.setNodeMarkup(position, undefined, next);
      }
    });
    if (transaction.docChanged) editor.view.dispatch(transaction);
  }, [definitions, editorInstance]);

  React.useImperativeHandle(forwardedRef, () => ({
    insertDynamic: (definition: DynamicContentDefinition): boolean => {
      const editor = editorRef.current;
      if (!editor || disabledRef.current) return false;
      return editor.chain().focus().insertContent({
        type: "dynamicToken",
        attrs: tokenAttributes(definition),
      }).run();
    },
    focus: (): void => { editorRef.current?.chain().focus().run(); },
    getEditor: (): Editor | null => editorRef.current,
  }), []);

  return (
    <div className={`landen-tiptap-token-editor landen-tiptap-token-editor--${variant}${disabled ? " is-disabled" : ""}`}>
      {showToolbar ? (
        <TiptapFormattingToolbar editor={editorInstance} variant={variant} disabled={disabled} />
      ) : null}
      <div
        ref={mountRef}
        className="landen-tiptap-token-editor__mount"
        // Do not let the block/row selection chrome consume the initial pointer
        // interaction. We intentionally do not preventDefault so native caret,
        // drag-to-select, touch selection, and IME behavior all remain intact.
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      />
    </div>
  );

});

TiptapTokenEditor.displayName = "TiptapTokenEditor";
