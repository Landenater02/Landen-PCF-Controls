/**
 * Pure TypeScript AST domain models for Email Communication Studio.
 * Zero external framework dependencies.
 */

export const LANDEN_EMAIL_SCHEMA_VERSION = 2 as const;
export const LANDEN_EMAIL_EDITOR_MARKER = "landen-block-email" as const;

export type EmailBlockType =
  | "paragraph"
  | "heading"
  | "button"
  | "image"
  | "divider"
  | "spacer"
  | "html";

export type EmailAlignment = "left" | "center" | "right";
export type EmailVerticalAlignment = "top" | "middle" | "bottom";

/** ProseMirror/Tiptap compatible JSON node tree. */
export type RichTextDocument = Record<string, unknown>;

export interface DynamicTokenNode {
  type: "dynamicToken";
  attrs: {
    key: string;
    label: string;
  };
}

export interface EmailDynamicDefinitionLike {
  key: string;
  displayName?: string;
  kind?: string;
  image?: {
    sourceFormat?: string;
    mimeType?: string;
    placeholderUrl?: string;
  };
}

export interface EmailSpacing {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EmailDesignSettings {
  contentWidth: number;
  backgroundColor: string;
  contentBackgroundColor: string;
  fontFamily: string;
  textColor: string;
  language: string;
  preheaderText?: string;
}

export interface EmailBlockBase {
  id: string;
  type: EmailBlockType;
  padding: EmailSpacing;
}

export interface EmailParagraphBlock extends EmailBlockBase {
  type: "paragraph";
  content: RichTextDocument;
  htmlFallback?: string;
  align: EmailAlignment;
  color: string;
  fontSize: number;
  lineHeight: number;
}

export interface EmailHeadingBlock extends EmailBlockBase {
  type: "heading";
  content: RichTextDocument;
  htmlFallback?: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  align: EmailAlignment;
  color: string;
  fontSize: number;
  lineHeight: number;
}

export interface EmailButtonBlock extends EmailBlockBase {
  type: "button";
  label: RichTextDocument;
  htmlFallback?: string;
  href: string;
  target: "_blank" | "_self";
  align: EmailAlignment;
  color: string;
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  horizontalPadding: number;
  verticalPadding: number;
  fontSize: number;
}

export interface EmailImageBlock extends EmailBlockBase {
  type: "image";
  src: string;
  alt: string;
  href: string;
  target: "_blank" | "_self";
  align: EmailAlignment;
  width: number;
}

export interface EmailDividerBlock extends EmailBlockBase {
  type: "divider";
  color: string;
  thickness: number;
  style: "solid" | "dashed" | "dotted";
}

export interface EmailSpacerBlock extends EmailBlockBase {
  type: "spacer";
  height: number;
}

export interface EmailHtmlBlock extends EmailBlockBase {
  type: "html";
  html: string;
}

export type EmailBlock =
  | EmailParagraphBlock
  | EmailHeadingBlock
  | EmailButtonBlock
  | EmailImageBlock
  | EmailDividerBlock
  | EmailSpacerBlock
  | EmailHtmlBlock;

export interface EmailColumn {
  id: string;
  width: number;
  verticalAlign: EmailVerticalAlignment;
  backgroundColor?: string;
  padding: EmailSpacing;
  blocks: EmailBlock[];
}

export interface EmailRow {
  id: string;
  backgroundColor?: string;
  padding: EmailSpacing;
  columns: EmailColumn[];
}

export interface LandenEmailDesign {
  schemaVersion: typeof LANDEN_EMAIL_SCHEMA_VERSION;
  editor: typeof LANDEN_EMAIL_EDITOR_MARKER;
  id: string;
  settings: EmailDesignSettings;
  rows: EmailRow[];
}
