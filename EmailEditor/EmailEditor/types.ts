import type { JSONTemplate } from "@unlayer/types";
import type { LandenEmailDesign } from "./emailBodyModel";

export interface TableReference {
  logicalName: string;
  entitySetName: string;
  displayName: string;
  primaryIdAttribute?: string;
  primaryNameAttribute?: string;
  isActivityParty?: boolean;
}

export interface NavigationSegment {
  schemaName: string;
  displayName: string;
  fromEntity: string;
  toEntity: string;
  toEntitySetName: string;
  navigationProperty: string;
  lookupAttribute: string;
}

export interface RecordPath {
  root: TableReference;
  segments: NavigationSegment[];
  terminal: TableReference;
  displayPath: string;
  /** Portable OData query that retrieves the selected terminal record/field from the trigger row. */
  odataQuery?: string;
  /** Property path through the expanded Web API response. */
  responsePath?: string[];
}

export interface DataFieldPath extends RecordPath {
  attributeLogicalName: string;
  attributeDisplayName: string;
  attributeType: string;
}

/** A one-to-many edge selected by an author. This is configuration only; the
 * delivery Flow/custom API is responsible for querying the matching rows. */
export interface RelatedItemsRelationship {
  schemaName: string;
  displayName: string;
  fromEntity: string;
  toEntity: string;
  toEntitySetName: string;
  navigationProperty: string;
  lookupAttribute: string;
}

export interface RelatedItemsSource {
  /** Single-record path from the trigger to the parent record whose related
   * items should be queried. Empty segments means the trigger row itself. */
  parentPath: RecordPath;
  relationship: RelatedItemsRelationship;
  itemTable: TableReference;
  /** Optional for Count; required for value-based aggregations. */
  attributeLogicalName?: string;
  attributeDisplayName?: string;
  attributeType?: string;
  displayPath: string;
}

export type InlineConditionOperator =
  | "equals"
  | "notEquals"
  | "contains"
  | "startsWith"
  | "endsWith"
  | "greaterThan"
  | "greaterThanOrEqual"
  | "lessThan"
  | "lessThanOrEqual"
  | "isEmpty"
  | "isNotEmpty";

export interface InlineConditionSettings {
  path: DataFieldPath;
  operator: InlineConditionOperator;
  compareValue?: string;
  whenTrue: string;
  whenFalse?: string;
}

export type RelatedItemsAggregation =
  | "join"
  | "count"
  | "sum"
  | "average"
  | "minimum"
  | "maximum";

export interface RelatedItemsSettings {
  source: RelatedItemsSource;
  aggregation: RelatedItemsAggregation;
  /** Used by Join. Semicolon is especially useful when the result is dropped
   * into To/Cc for a set of related email addresses. */
  separator?: string;
  distinct?: boolean;
}

export type DynamicContentKind = "text" | "image" | "condition" | "relatedItems";

export type DynamicImageSourceFormat =
  | "auto"
  | "url"
  | "dataUri"
  | "base64"
  | "dataverseImage";

export interface DynamicImageSettings {
  /** How the delivery layer should interpret the resolved field value. */
  sourceFormat: DynamicImageSourceFormat;
  /** Used when sourceFormat is base64; optional for resolver-managed image columns. */
  mimeType?: string;
  /** Friendly editor-only preview URL. Generated once so renaming a value does not break saved designs. */
  placeholderUrl?: string;
}

export interface DynamicContentDefinition {
  id: string;
  key: string;
  displayName: string;
  sourcePath: string;
  defaultValue: string;
  /** Defaults to text for backwards compatibility with earlier saved templates. */
  kind?: DynamicContentKind;
  /** Present only for dynamic image sources. */
  image?: DynamicImageSettings;
  /** Present only for inline conditional values. */
  condition?: InlineConditionSettings;
  /** Present only for related-item aggregations. */
  relatedItems?: RelatedItemsSettings;
  /** Direct single-value source used by text/image values. */
  path?: DataFieldPath;
}

export type TriggerMessage = "Manual" | "Create" | "Update";

export interface TriggerConfiguration {
  schemaVersion: 1;
  enabled: boolean;
  root?: TableReference;
  message: TriggerMessage;
  updateAttributes: string[];
}

export interface RecipientDefinition {
  id: string;
  displayName: string;
  path: RecordPath;
}

export interface RecipientConfiguration {
  schemaVersion: 1;
  recipients: RecipientDefinition[];
  /** Free-form recipient expression. May mix literal addresses and hidden runtime dynamic values. */
  template?: string;
}

export interface SingleRecordConfiguration {
  schemaVersion: 1;
  record?: RecipientDefinition;
}

export interface CommunicationAuthoringState {
  subject: string;
  preheaderText: string;
  sendMode: number;
  importance: number;
  allowParentOverride: boolean;
  dynamicContent: DynamicContentDefinition[];
  trigger: TriggerConfiguration;
  regarding: SingleRecordConfiguration;
  sender: SingleRecordConfiguration;
  to: RecipientConfiguration;
  cc: RecipientConfiguration;
  bcc: RecipientConfiguration;
}

export interface EmailEditorState {
  schemaVersion: 1;
  design: StoredEmailDesign;
  dynamicContent: DynamicContentDefinition[];
}

/** Retained only so existing Unlayer-authored Email Communication rows can be
 * imported once into the first-party schema. New saves always use
 * `LandenEmailDesign`. */
export type EmailDesign = JSONTemplate<"email">;
export type StoredEmailDesign = EmailDesign | LandenEmailDesign;

export interface ParsedEmailDocument {
  html: string;
  design?: StoredEmailDesign;
  dynamicContent: DynamicContentDefinition[];
  hasEditorState: boolean;
  warning?: string;
}

export type SaveStatus = "ready" | "dirty" | "saving" | "saved" | "error";

export interface TestSendRow {
  id: string;
  displayName: string;
}

export type TestSendStatus = "pending" | "queued" | "processing" | "sent" | "failed";

export interface TestSendProgress {
  requestId: string;
  dispatchId?: string;
  status: TestSendStatus;
  error?: string;
  deliveryMode?: string;
  renderedSubject?: string;
}
