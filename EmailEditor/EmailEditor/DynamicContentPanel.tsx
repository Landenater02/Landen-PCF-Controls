import * as React from "react";
import { DataverseAuthoringService } from "./dataverseMetadata";
import { endDynamicValueDrag, startDynamicValueDrag } from "./DynamicValueDrag";
import { PathPicker } from "./PathPicker";
import { RelatedItemsPicker } from "./RelatedItemsPicker";
import { dynamicImagePlaceholderUrl, suggestTokenKey } from "./emailDocument";
import {
  DataFieldPath,
  DynamicContentDefinition,
  DynamicContentKind,
  DynamicImageSourceFormat,
  InlineConditionOperator,
  RelatedItemsAggregation,
  RelatedItemsSource,
  TableReference,
} from "./types";

export interface DynamicContentPanelProps {
  definitions: DynamicContentDefinition[];
  root?: TableReference;
  service: DataverseAuthoringService;
  disabled: boolean;
  onChange: (definitions: DynamicContentDefinition[]) => void;
  onDragStateChange?: (definition?: DynamicContentDefinition) => void;
  onInsertBody?: (definition: DynamicContentDefinition) => void;
  /** Removes standalone-rail chrome when hosted inside the editor side pane. */
  embedded?: boolean;
}

type PanelPage = "use" | "manage";
type PickerMode = "field" | "relatedItems" | undefined;
type FilterKind = "all" | DynamicContentKind;
type DraftStep = "kind" | "details";

interface DefinitionDraft {
  id?: string;
  displayName: string;
  key: string;
  sourcePath: string;
  defaultValue: string;
  kind: DynamicContentKind;
  imageSourceFormat: DynamicImageSourceFormat;
  imageMimeType: string;
  imagePlaceholderUrl?: string;
  path?: DataFieldPath;
  conditionOperator: InlineConditionOperator;
  conditionCompareValue: string;
  conditionWhenTrue: string;
  conditionWhenFalse: string;
  relatedSource?: RelatedItemsSource;
  relatedAggregation: RelatedItemsAggregation;
  relatedSeparator: string;
  relatedDistinct: boolean;
}

const EMPTY_DRAFT: DefinitionDraft = {
  displayName: "",
  key: "",
  sourcePath: "",
  defaultValue: "",
  kind: "text",
  imageSourceFormat: "auto",
  imageMimeType: "image/png",
  conditionOperator: "equals",
  conditionCompareValue: "",
  conditionWhenTrue: "",
  conditionWhenFalse: "",
  relatedAggregation: "join",
  relatedSeparator: "; ",
  relatedDistinct: false,
};

const NUMERIC_TYPES = new Set(["Integer", "BigInt", "Decimal", "Double", "Money"]);

function createDefinitionId(): string {
  return `dynamic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nextAvailableKey(base: string, definitions: DynamicContentDefinition[], currentId?: string): string {
  const used = new Set(definitions.filter((definition) => definition.id !== currentId).map((definition) => definition.key));
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

function isImageField(path?: DataFieldPath): boolean {
  return path?.attributeType === "Image";
}


function kindLabel(kind?: DynamicContentKind): string {
  switch (kind) {
    case "image": return "Field from record";
    case "condition": return "Conditional text";
    case "relatedItems": return "Related records";
    default: return "Field from record";
  }
}

function kindDescription(kind: DynamicContentKind): string {
  switch (kind) {
    case "image": return "Use a field from the trigger record or one related record.";
    case "condition": return "Show different text when a field matches a rule.";
    case "relatedItems": return "Use values from multiple records related to the trigger.";
    default: return "Use a field from the trigger record or one related record.";
  }
}

function kindIcon(kind?: DynamicContentKind): string {
  switch (kind) {
    case "image": return "⠿";
    case "condition": return "◇";
    case "relatedItems": return "☷";
    default: return "⠿";
  }
}

function operatorLabel(operator: InlineConditionOperator): string {
  switch (operator) {
    case "notEquals": return "is not equal to";
    case "contains": return "contains";
    case "startsWith": return "starts with";
    case "endsWith": return "ends with";
    case "greaterThan": return "is greater than";
    case "greaterThanOrEqual": return "is greater than or equal to";
    case "lessThan": return "is less than";
    case "lessThanOrEqual": return "is less than or equal to";
    case "isEmpty": return "is empty";
    case "isNotEmpty": return "is not empty";
    default: return "is equal to";
  }
}

function aggregationLabel(aggregation: RelatedItemsAggregation): string {
  switch (aggregation) {
    case "count": return "Count records";
    case "sum": return "Total";
    case "average": return "Average";
    case "minimum": return "Minimum";
    case "maximum": return "Maximum";
    default: return "Combine values";
  }
}

function needsComparison(operator: InlineConditionOperator): boolean {
  return operator !== "isEmpty" && operator !== "isNotEmpty";
}

function matchesFilter(definition: DynamicContentDefinition, search: string, filter: FilterKind): boolean {
  const actualKind = definition.kind || "text";
  if (filter !== "all") {
    const matchesFieldFilter = filter === "text" && (actualKind === "text" || actualKind === "image");
    if (!matchesFieldFilter && actualKind !== filter) return false;
  }
  const needle = search.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [definition.displayName, definition.sourcePath, kindLabel(definition.kind)]
    .join(" ")
    .toLocaleLowerCase()
    .includes(needle);
}

export const DynamicContentPanel: React.FC<DynamicContentPanelProps> = ({
  definitions,
  root,
  service,
  disabled,
  onChange,
  onDragStateChange,
  onInsertBody,
  embedded = false,
}) => {
  const [page, setPage] = React.useState<PanelPage>("use");
  const [draft, setDraft] = React.useState<DefinitionDraft>();
  const [draftStep, setDraftStep] = React.useState<DraftStep>("kind");
  const [error, setError] = React.useState("");
  const [pickerMode, setPickerMode] = React.useState<PickerMode>();
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<FilterKind>("all");
  const [pendingDelete, setPendingDelete] = React.useState<DynamicContentDefinition>();

  const openNew = (kind?: DynamicContentKind): void => {
    setError("");
    setDraft({ ...EMPTY_DRAFT, kind: kind || "text" });
    setDraftStep(kind ? "details" : "kind");
    setPickerMode(undefined);
  };

  const openEdit = (definition: DynamicContentDefinition): void => {
    setError("");
    setDraft({
      id: definition.id,
      displayName: definition.displayName,
      key: definition.key,
      sourcePath: definition.sourcePath,
      defaultValue: definition.defaultValue,
      kind: definition.kind || "text",
      imageSourceFormat: definition.image?.sourceFormat || (definition.path?.attributeType === "Image" ? "dataverseImage" : "auto"),
      imageMimeType: definition.image?.mimeType || "image/png",
      imagePlaceholderUrl: definition.image?.placeholderUrl,
      path: definition.path || definition.condition?.path,
      conditionOperator: definition.condition?.operator || "equals",
      conditionCompareValue: definition.condition?.compareValue || "",
      conditionWhenTrue: definition.condition?.whenTrue || "",
      conditionWhenFalse: definition.condition?.whenFalse || "",
      relatedSource: definition.relatedItems?.source,
      relatedAggregation: definition.relatedItems?.aggregation || "join",
      relatedSeparator: definition.relatedItems?.separator ?? "; ",
      relatedDistinct: definition.relatedItems?.distinct === true,
    });
    setDraftStep("details");
    setPickerMode(undefined);
  };

  const updateDraft = (changes: Partial<DefinitionDraft>): void => {
    setDraft((current) => (current ? { ...current, ...changes } : current));
  };

  const chooseKind = (kind: DynamicContentKind): void => {
    setDraft((current) => {
      if (!current || current.kind === kind) return current ? { ...current, kind } : current;
      return {
        ...EMPTY_DRAFT,
        id: current.id,
        key: current.key,
        displayName: current.displayName,
        kind,
      };
    });
    setError("");
    setPickerMode(undefined);
    setDraftStep("details");
  };

  const applyPath = (path: DataFieldPath): void => {
    setDraft((current) => {
      if (!current) return current;
      const isFieldDefinition = current.kind === "text" || current.kind === "image";
      const kind: DynamicContentKind = isFieldDefinition
        ? (path.attributeType === "Image" ? "image" : "text")
        : current.kind;
      const imageSourceFormat = kind === "image"
        ? "dataverseImage"
        : current.imageSourceFormat === "dataverseImage" ? "auto" : current.imageSourceFormat;
      return {
        ...current,
        kind,
        displayName: current.displayName || path.attributeDisplayName,
        sourcePath: path.displayPath,
        imageSourceFormat,
        path,
      };
    });
    setPickerMode(undefined);
  };

  const applyRelatedSource = (source: RelatedItemsSource, suggested?: RelatedItemsAggregation): void => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        relatedSource: source,
        sourcePath: source.displayPath,
        relatedAggregation: suggested || current.relatedAggregation,
        displayName: current.displayName || (source.attributeDisplayName
          ? `${source.relationship.displayName} ${source.attributeDisplayName}`
          : `${source.relationship.displayName} Count`),
      };
    });
    setPickerMode(undefined);
  };

  const saveDraft = (): void => {
    if (!draft) return;
    const displayName = draft.displayName.trim();
    if (!displayName) {
      setError("Give this value a short label that will be easy to recognize while composing the email.");
      return;
    }

    if (definitions.some((definition) =>
      definition.id !== draft.id
      && definition.displayName.trim().toLocaleLowerCase() === displayName.toLocaleLowerCase())) {
      setError("That name is already in use. Choose a unique name.");
      return;
    }

    if ((draft.kind === "text" || draft.kind === "image" || draft.kind === "condition") && !draft.path) {
      setError(draft.kind === "condition" ? "Choose the field this condition should check." : "Choose where this value comes from.");
      return;
    }
    if (draft.kind === "image" && !["String", "Memo", "Image"].includes(draft.path!.attributeType)) {
      setError("Choose an image column or a text field that contains an image source.");
      return;
    }
    if (draft.kind === "condition" && needsComparison(draft.conditionOperator) && !draft.conditionCompareValue.trim()) {
      setError("Enter the value to compare against.");
      return;
    }
    if (draft.kind === "condition" && !draft.conditionWhenTrue.trim()) {
      setError("Enter what should appear when the condition matches.");
      return;
    }
    if (draft.kind === "relatedItems" && !draft.relatedSource) {
      setError("Choose which related records to use.");
      return;
    }
    if (draft.kind === "relatedItems" && draft.relatedAggregation !== "count" && !draft.relatedSource?.attributeLogicalName) {
      setError("Choose a field from the related records, or use Count records.");
      return;
    }
    if (["sum", "average", "minimum", "maximum"].includes(draft.relatedAggregation)
      && draft.relatedSource?.attributeType
      && !NUMERIC_TYPES.has(draft.relatedSource.attributeType)) {
      setError("That calculation needs a numeric field. Choose Combine values for text fields.");
      return;
    }

    let keySeed = displayName;
    if (draft.path) keySeed = `${draft.path.terminal.logicalName}_${draft.path.attributeLogicalName}_${draft.kind}`;
    if (draft.relatedSource) keySeed = `${draft.relatedSource.itemTable.logicalName}_${draft.relatedSource.attributeLogicalName || "count"}_${draft.relatedAggregation}`;
    const suggested = suggestTokenKey(keySeed);
    const key = draft.key || nextAvailableKey(suggested, definitions, draft.id);
    const id = draft.id || createDefinitionId();
    const sourceFormat: DynamicImageSourceFormat = draft.kind === "image"
      ? (draft.path!.attributeType === "Image" ? "dataverseImage" : draft.imageSourceFormat)
      : "auto";

    let definition: DynamicContentDefinition = {
      id,
      key,
      displayName,
      sourcePath: draft.kind === "relatedItems"
        ? draft.relatedSource!.displayPath
        : draft.path?.displayPath || draft.sourcePath,
      defaultValue: draft.defaultValue,
      kind: draft.kind,
      path: draft.kind === "text" || draft.kind === "image" ? draft.path : undefined,
      image: draft.kind === "image" ? {
        sourceFormat,
        mimeType: sourceFormat === "base64" ? (draft.imageMimeType.trim() || "image/png") : undefined,
        placeholderUrl: draft.imagePlaceholderUrl,
      } : undefined,
      condition: draft.kind === "condition" ? {
        path: draft.path!,
        operator: draft.conditionOperator,
        compareValue: needsComparison(draft.conditionOperator) ? draft.conditionCompareValue : undefined,
        whenTrue: draft.conditionWhenTrue,
        whenFalse: draft.conditionWhenFalse || undefined,
      } : undefined,
      relatedItems: draft.kind === "relatedItems" ? {
        source: draft.relatedSource!,
        aggregation: draft.relatedAggregation,
        separator: draft.relatedAggregation === "join" ? draft.relatedSeparator : undefined,
        distinct: draft.relatedAggregation === "join" ? draft.relatedDistinct : undefined,
      } : undefined,
    };

    if (definition.kind === "image" && !definition.image?.placeholderUrl) {
      definition = {
        ...definition,
        image: { ...definition.image!, placeholderUrl: dynamicImagePlaceholderUrl(definition) },
      };
    }

    const nextDefinitions = draft.id
      ? definitions.map((item) => (item.id === draft.id ? definition : item))
      : [...definitions, definition];
    onChange(nextDefinitions);
    setDraft(undefined);
    setError("");
    setPage("use");
    setSearch("");
    setFilter("all");
  };

  const deleteDefinition = (definition: DynamicContentDefinition): void => {
    setPendingDelete(definition);
  };

  const confirmDeleteDefinition = (): void => {
    if (!pendingDelete) return;
    onChange(definitions.filter((item) => item.id !== pendingDelete.id));
    setPendingDelete(undefined);
  };

  const visibleUseDefinitions = definitions.filter((definition) => matchesFilter(definition, search, filter));
  const visibleManageDefinitions = definitions.filter((definition) => matchesFilter(definition, search, "all"));

  const valueCard = (definition: DynamicContentDefinition): React.ReactNode => (
    <article
      className={`landen-dynamic-value-card landen-dynamic-value-card--${definition.kind || "text"}`}
      key={definition.id}
      draggable={!disabled}
      title={`Drag “${definition.displayName}” into the email or choose Insert`}
      aria-label={`${definition.displayName}. ${kindLabel(definition.kind)}. Drag into a compatible email field or choose Insert.`}
      onDragStart={(event) => {
        startDynamicValueDrag(event, definition);
        onDragStateChange?.(definition);
      }}
      onDragEnd={() => {
        endDynamicValueDrag();
        onDragStateChange?.(undefined);
      }}
    >
      <span className="landen-dynamic-value-card__grip" aria-hidden="true">{kindIcon(definition.kind)}</span>
      <span className="landen-dynamic-value-card__content">
        <strong>{definition.displayName}</strong>
        <small>{definition.sourcePath}</small>
        {definition.kind === "condition" && definition.condition && <em>If {definition.condition.path.attributeDisplayName} {operatorLabel(definition.condition.operator)}</em>}
        {definition.kind === "relatedItems" && definition.relatedItems && <em>{aggregationLabel(definition.relatedItems.aggregation)}</em>}
      </span>
      <span className="landen-dynamic-value-card__actions">
        <span className="landen-dynamic-value-card__type">{kindLabel(definition.kind)}</span>
        {onInsertBody && (
          <button
            type="button"
            draggable={false}
            disabled={disabled}
            title={`Insert ${definition.displayName} at the active email-body cursor`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onInsertBody(definition);
            }}
          >Insert</button>
        )}
      </span>
    </article>
  );

  const definitionDetails = (definition: DynamicContentDefinition): React.ReactNode => {
    if (definition.kind === "condition" && definition.condition) {
      return <><em>Conditional text</em><em>{operatorLabel(definition.condition.operator)}</em></>;
    }
    if (definition.kind === "relatedItems" && definition.relatedItems) {
      return <><em>Related records</em><em>{aggregationLabel(definition.relatedItems.aggregation)}</em></>;
    }
    if (definition.kind === "image") return <><em>Field value</em><em>Image column</em></>;
    return <em>Field value</em>;
  };

  const numericRelatedField = draft?.relatedSource?.attributeType
    ? NUMERIC_TYPES.has(draft.relatedSource.attributeType)
    : false;

  const quickTypeButton = (kind: DynamicContentKind): React.ReactNode => (
    <button type="button" key={kind} disabled={disabled || !root} onClick={() => openNew(kind)}>
      <span className="landen-quick-type-icon" aria-hidden="true">{kindIcon(kind)}</span>
      <span><strong>{kindLabel(kind)}</strong><small>{kindDescription(kind)}</small></span>
    </button>
  );

  return (
    <aside className={`landen-email-personalize${embedded ? " landen-email-personalize--embedded" : ""}`} aria-label="Personalize email">
      <div className="landen-email-personalize__header landen-dynamic-panel-header">
        <div><h2>Personalize</h2><p>Set up reusable values, then drag them into your email.</p></div>
        <button
          type="button"
          className="landen-email-icon-button landen-dynamic-new-button"
          disabled={disabled || !root}
          aria-label="Add personalized value"
          title="Add personalized value"
          onClick={() => openNew()}
        >+</button>
      </div>

      <nav className="landen-dynamic-panel-tabs" aria-label="Personalization pages">
        <button type="button" className={page === "use" ? "active" : ""} onClick={() => setPage("use")}>Use in email</button>
        <button type="button" className={page === "manage" ? "active" : ""} onClick={() => setPage("manage")}>Set up values</button>
      </nav>

      {!root && (
        <div className="landen-email-empty-state landen-email-empty-state--panel">
          <strong>Set up the trigger first</strong>
          <p>Personalized values start from the record that triggers this email.</p>
        </div>
      )}

      {root && page === "use" && (
        <section className="landen-dynamic-values-page">
          {definitions.length === 0 ? (
            <div className="landen-dynamic-onboarding">
              <strong>Create your first personalized value</strong>
              <p>Start with a field from the trigger record. Image columns are selected through Field from record just like any other field. You can also add conditions and related records.</p>
              <div className="landen-dynamic-quick-types">
                {quickTypeButton("text")}
                {quickTypeButton("condition")}
                {quickTypeButton("relatedItems")}
              </div>
            </div>
          ) : (
            <>
              <div className="landen-dynamic-use-help">
                <span aria-hidden="true">↗</span>
                <p><strong>Use Insert, or drag the value to the exact field where it belongs.</strong> The designer keeps a structured pill while saved HTML keeps the unchanged flow token.</p>
              </div>
              <div className="landen-dynamic-tools">
                <div className="landen-dynamic-search"><span aria-hidden="true">⌕</span><input type="search" value={search} placeholder="Find a personalized value" onChange={(event) => setSearch(event.target.value)} /></div>
                <select aria-label="Filter personalized values" value={filter} onChange={(event) => setFilter(event.target.value as FilterKind)}>
                  <option value="all">All types</option>
                  <option value="text">Fields</option>
                  <option value="condition">Conditions</option>
                  <option value="relatedItems">Related records</option>
                </select>
              </div>
              {visibleUseDefinitions.length > 0 ? (
                <div className="landen-dynamic-value-list">{visibleUseDefinitions.map(valueCard)}</div>
              ) : (
                <div className="landen-dynamic-no-results"><strong>No matches</strong><span>Try a different search or filter.</span></div>
              )}
            </>
          )}
        </section>
      )}

      {root && page === "manage" && (
        <section className="landen-dynamic-config-page">
          <div className="landen-dynamic-config-page__heading">
            <div><strong>Set up personalized values</strong><small>{definitions.length} configured {definitions.length === 1 ? "value" : "values"}</small></div>
            <button className="landen-email-primary-button" type="button" disabled={disabled} onClick={() => openNew()}>Add value</button>
          </div>
          {definitions.length > 0 && (
            <div className="landen-dynamic-search landen-dynamic-search--manage"><span aria-hidden="true">⌕</span><input type="search" value={search} placeholder="Find a value" onChange={(event) => setSearch(event.target.value)} /></div>
          )}
          {definitions.length === 0 ? (
            <div className="landen-email-empty-state"><p>No personalized values have been set up yet.</p><button type="button" disabled={disabled} onClick={() => openNew()}>Add a value</button></div>
          ) : visibleManageDefinitions.length > 0 ? (
            <div className="landen-dynamic-config-list">
              {visibleManageDefinitions.map((definition) => (
                <article className="landen-dynamic-config-row" key={definition.id}>
                  <div><strong>{definition.displayName}</strong><small>{definition.sourcePath}</small>{definitionDetails(definition)}</div>
                  <div className="landen-dynamic-config-row__actions">
                    <button type="button" disabled={disabled} onClick={() => openEdit(definition)}>Edit</button>
                    <button type="button" disabled={disabled} onClick={() => deleteDefinition(definition)}>Remove</button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="landen-dynamic-no-results"><strong>No matches</strong><span>Try a different search.</span></div>
          )}
        </section>
      )}

      {draft && pickerMode === undefined && (
        <div className="landen-email-dialog-backdrop" role="presentation">
          <section className="landen-email-dialog landen-dynamic-definition-dialog" role="dialog" aria-modal="true" aria-label={draft.id ? "Edit personalized value" : "Add personalized value"}>
            <div className="landen-email-dialog__header">
              <div>
                <h2>{draft.id ? `Edit ${draft.displayName || "personalized value"}` : draftStep === "kind" ? "Add personalized value" : `Add ${kindLabel(draft.kind)}`}</h2>
                <p className="landen-dialog-subtitle">{draftStep === "kind" ? "Choose the kind of value you want to use in the email." : kindDescription(draft.kind)}</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setDraft(undefined)}>×</button>
            </div>

            {draftStep === "kind" ? (
              <div className="landen-kind-choice-page">
                <div className="landen-kind-choice-grid">
                  {(["text", "condition", "relatedItems"] as DynamicContentKind[]).map((kind) => (
                    <button type="button" key={kind} onClick={() => chooseKind(kind)}>
                      <span className="landen-kind-choice-icon" aria-hidden="true">{kindIcon(kind)}</span>
                      <span><strong>{kindLabel(kind)}</strong><small>{kindDescription(kind)}</small></span>
                      <span className="landen-kind-choice-chevron" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
                <div className="landen-email-dialog__footer"><button type="button" onClick={() => setDraft(undefined)}>Cancel</button></div>
              </div>
            ) : (
              <div className="landen-dynamic-definition-body">
                <div className="landen-selected-kind-summary">
                  <span className="landen-selected-kind-summary__icon" aria-hidden="true">{kindIcon(draft.kind)}</span>
                  <span><strong>{kindLabel(draft.kind)}</strong><small>{kindDescription(draft.kind)}</small></span>
                  <button type="button" onClick={() => setDraftStep("kind")}>Change</button>
                </div>

                {(draft.kind === "text" || draft.kind === "image" || draft.kind === "condition") && (
                  <label className="landen-definition-field landen-definition-field--source">
                    <span>{draft.kind === "condition" ? "Field to check" : "Where should this value come from?"}</span>
                    <button className="landen-path-summary-button" type="button" disabled={!root} onClick={() => setPickerMode("field")}>
                      <span>
                        <strong>{draft.path?.displayPath || draft.sourcePath || "Choose a field"}</strong>
                        <small>{draft.path ? "Click to change" : "Choose from the trigger record or a related record"}</small>
                      </span>
                      <span>›</span>
                    </button>
                  </label>
                )}

                {draft.kind === "condition" && draft.path && (
                  <div className="landen-condition-builder landen-condition-builder--sentence">
                    <div className="landen-condition-sentence"><span>If</span><strong>{draft.path.attributeDisplayName}</strong></div>
                    <label><span>Condition</span><select value={draft.conditionOperator} onChange={(event) => updateDraft({ conditionOperator: event.target.value as InlineConditionOperator })}>
                      <option value="equals">is equal to</option>
                      <option value="notEquals">is not equal to</option>
                      <option value="contains">contains</option>
                      <option value="startsWith">starts with</option>
                      <option value="endsWith">ends with</option>
                      <option value="greaterThan">is greater than</option>
                      <option value="greaterThanOrEqual">is greater than or equal to</option>
                      <option value="lessThan">is less than</option>
                      <option value="lessThanOrEqual">is less than or equal to</option>
                      <option value="isEmpty">is empty</option>
                      <option value="isNotEmpty">is not empty</option>
                    </select></label>
                    {needsComparison(draft.conditionOperator) && <label><span>Compare with</span><input type="text" value={draft.conditionCompareValue} placeholder="Value" onChange={(event) => updateDraft({ conditionCompareValue: event.target.value })} /></label>}
                    <label><span>Insert this text</span><input type="text" value={draft.conditionWhenTrue} placeholder="Text when true" onChange={(event) => updateDraft({ conditionWhenTrue: event.target.value })} /></label>
                    <label><span>Otherwise <em>(optional)</em></span><input type="text" value={draft.conditionWhenFalse} placeholder="Leave blank to insert nothing" onChange={(event) => updateDraft({ conditionWhenFalse: event.target.value })} /></label>
                    <div className="landen-condition-preview"><small>Result</small><strong>{draft.conditionWhenTrue || "matching text"}</strong><span> / </span><strong>{draft.conditionWhenFalse || "nothing"}</strong></div>
                  </div>
                )}

                {draft.kind === "relatedItems" && (
                  <div className="landen-related-items-builder">
                    <label>
                      <span>Which related records?</span>
                      <button className="landen-path-summary-button" type="button" disabled={!root} onClick={() => setPickerMode("relatedItems")}>
                        <span><strong>{draft.relatedSource?.displayPath || "Choose related records"}</strong><small>{draft.relatedSource ? "Click to change" : "Example: Account → Contacts → Email"}</small></span><span>›</span>
                      </button>
                    </label>

                    {draft.relatedSource && (
                      <>
                        <label><span>Result</span><select value={draft.relatedAggregation} onChange={(event) => updateDraft({ relatedAggregation: event.target.value as RelatedItemsAggregation })}>
                          <option value="join" disabled={!draft.relatedSource.attributeLogicalName}>Combine the values</option>
                          <option value="count">Count the records</option>
                          <option value="sum" disabled={!numericRelatedField}>Total the values</option>
                          <option value="average" disabled={!numericRelatedField}>Average the values</option>
                          <option value="minimum" disabled={!numericRelatedField}>Smallest value</option>
                          <option value="maximum" disabled={!numericRelatedField}>Largest value</option>
                        </select></label>
                        {draft.relatedAggregation === "join" && (
                          <div className="landen-related-join-options">
                            <label><span>Separate values with</span><input type="text" value={draft.relatedSeparator} placeholder="; " onChange={(event) => updateDraft({ relatedSeparator: event.target.value })} /><small>For multiple email addresses, use a semicolon and space.</small></label>
                            <label className="landen-check-row"><input type="checkbox" checked={draft.relatedDistinct} onChange={(event) => updateDraft({ relatedDistinct: event.target.checked })} /><span>Remove duplicates</span></label>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                <label className="landen-definition-field">
                  <span>Label in the editor</span>
                  <input type="text" value={draft.displayName} placeholder={draft.kind === "condition" ? "Renewal message" : draft.kind === "relatedItems" ? "Contact emails" : draft.kind === "image" ? "Account logo" : "Primary contact email"} autoFocus={Boolean(draft.path || draft.relatedSource)} onChange={(event) => updateDraft({ displayName: event.target.value })} />
                  <small>Use a short name people will recognize while composing the email.</small>
                </label>

                {(draft.kind === "text" || draft.kind === "image" || draft.kind === "relatedItems") && (
                  <details className="landen-definition-advanced">
                    <summary>Advanced options</summary>
                    <div>
                      {draft.kind === "image" && draft.path && !isImageField(draft.path) && (
                        <label><span>How is the image stored?</span><select value={draft.imageSourceFormat} onChange={(event) => updateDraft({ imageSourceFormat: event.target.value as DynamicImageSourceFormat })}>
                          <option value="auto">Detect automatically</option>
                          <option value="url">Image URL</option>
                          <option value="dataUri">Complete data URI</option>
                          <option value="base64">Base64 image data</option>
                        </select><small>Automatic is recommended unless you know the exact format.</small></label>
                      )}
                      {draft.kind === "image" && isImageField(draft.path) && <div className="landen-image-format-note"><strong>Image column</strong><span>This image will be prepared automatically when the email is sent.</span></div>}
                      {draft.kind === "image" && draft.imageSourceFormat === "base64" && !isImageField(draft.path) && (
                        <label><span>Image type</span><select value={draft.imageMimeType} onChange={(event) => updateDraft({ imageMimeType: event.target.value })}>
                          <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/gif">GIF</option><option value="image/bmp">BMP</option>
                        </select></label>
                      )}
                      <label><span>{draft.kind === "image" ? "Fallback image source" : "Fallback value"} <em>(optional)</em></span><input type="text" value={draft.defaultValue} placeholder={draft.kind === "image" ? "Fallback URL or data URI" : "Used when no value is returned"} onChange={(event) => updateDraft({ defaultValue: event.target.value })} /></label>
                    </div>
                  </details>
                )}

                {error && <p className="landen-email-dialog__error" role="alert">{error}</p>}
                <div className="landen-email-dialog__footer">
                  <button className="landen-email-primary-button" type="button" onClick={saveDraft}>{draft.id ? "Save changes" : "Create value"}</button>
                  <button type="button" onClick={() => setDraft(undefined)}>Cancel</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {draft && pickerMode === "field" && root && (
        <PathPicker
          service={service}
          root={root}
          mode="field"
          title={draft.kind === "condition" ? "Choose field to check" : "Choose a field"}
          initialSegments={draft.path?.segments}
          allowedFieldTypes={undefined}
          onCancel={() => setPickerMode(undefined)}
          onSelectField={applyPath}
        />
      )}

      {draft && pickerMode === "relatedItems" && root && (
        <RelatedItemsPicker
          service={service}
          root={root}
          initialSource={draft.relatedSource}
          onCancel={() => setPickerMode(undefined)}
          onSelect={applyRelatedSource}
        />
      )}

      {pendingDelete && (
        <div className="landen-email-dialog-backdrop" role="presentation">
          <section className="landen-email-dialog landen-value-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="landen-value-delete-title">
            <div className="landen-email-dialog__header">
              <div>
                <h2 id="landen-value-delete-title">Remove this personalized value?</h2>
                <p>“{pendingDelete.displayName}” may already be used in the email.</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setPendingDelete(undefined)}>×</button>
            </div>
            <div className="landen-value-delete-dialog__body">
              <p>The email layout will stay in place, but anywhere this value is already used will need to be updated before sending.</p>
            </div>
            <div className="landen-email-dialog__footer">
              <button type="button" onClick={() => setPendingDelete(undefined)}>Keep value</button>
              <button className="landen-email-danger-button" type="button" onClick={confirmDeleteDefinition}>Remove value</button>
            </div>
          </section>
        </div>
      )}
    </aside>
  );
};
