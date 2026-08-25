import * as React from "react";
import {
  AttributeMetadataItem,
  DataverseAuthoringService,
  RelationshipMetadataItem,
  TableMetadataItem,
} from "./dataverseMetadata";
import {
  DataFieldPath,
  NavigationSegment,
  RecordPath,
  TableReference,
} from "./types";
import { buildFieldPath, buildRecordPath } from "./dataverseMetadata";

export type PathPickerMode = "field" | "record" | "recipient";

export interface PathPickerProps {
  service: DataverseAuthoringService;
  root: TableReference;
  mode: PathPickerMode;
  title: string;
  initialSegments?: NavigationSegment[];
  /** Optional attribute-type filter used by specialized pickers such as dynamic images. */
  allowedFieldTypes?: string[];
  onCancel: () => void;
  onSelectField?: (path: DataFieldPath) => void;
  onSelectRecord?: (path: RecordPath) => void;
}

function tableRef(table: TableMetadataItem): TableReference {
  return {
    logicalName: table.logicalName,
    entitySetName: table.entitySetName,
    displayName: table.displayName,
    primaryIdAttribute: table.primaryIdAttribute,
    primaryNameAttribute: table.primaryNameAttribute,
    isActivityParty: table.isActivityParty,
  };
}

function relationshipSegment(
  relationship: RelationshipMetadataItem,
  target: TableMetadataItem,
): NavigationSegment {
  return {
    schemaName: relationship.schemaName,
    displayName: target.displayName,
    fromEntity: relationship.fromEntity,
    toEntity: relationship.toEntity,
    toEntitySetName: target.entitySetName,
    navigationProperty: relationship.navigationProperty,
    lookupAttribute: relationship.lookupAttribute,
  };
}

function matches(search: string, ...values: string[]): boolean {
  if (!search.trim()) {
    return true;
  }
  const needle = search.trim().toLowerCase();
  return values.some((value) => value.toLowerCase().includes(needle));
}

export const PathPicker: React.FC<PathPickerProps> = ({
  service,
  root,
  mode,
  title,
  initialSegments,
  allowedFieldTypes,
  onCancel,
  onSelectField,
  onSelectRecord,
}) => {
  const [segments, setSegments] = React.useState<NavigationSegment[]>(initialSegments || []);
  const [table, setTable] = React.useState<TableMetadataItem>();
  const [history, setHistory] = React.useState<TableReference[]>([root]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async (logicalName: string): Promise<void> => {
    setLoading(true);
    setError("");
    try {
      setTable(await service.getTable(logicalName));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load available fields and relationships.");
    } finally {
      setLoading(false);
    }
  }, [service]);

  React.useEffect(() => {
    let cancelled = false;
    const initialize = async (): Promise<void> => {
      try {
        let current = await service.getTable(root.logicalName);
        const nextHistory: TableReference[] = [tableRef(current)];
        for (const segment of initialSegments || []) {
          current = await service.getTable(segment.toEntity);
          nextHistory.push(tableRef(current));
        }
        if (!cancelled) {
          setHistory(nextHistory);
          setTable(current);
          setLoading(false);
        }
      } catch (reason) {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Could not load available fields and relationships.");
          setLoading(false);
        }
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, [initialSegments, root.logicalName, service]);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  const navigate = async (relationship: RelationshipMetadataItem): Promise<void> => {
    if (relationship.collection) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const target = await service.getTable(relationship.toEntity);
      setSegments((current) => [...current, relationshipSegment(relationship, target)]);
      setHistory((current) => [...current, tableRef(target)]);
      setTable(target);
      setSearch("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load related-table metadata.");
    } finally {
      setLoading(false);
    }
  };

  const goToCrumb = async (index: number): Promise<void> => {
    const target = history[index];
    if (!target) {
      return;
    }
    setSegments((current) => current.slice(0, index));
    setHistory((current) => current.slice(0, index + 1));
    setSearch("");
    await load(target.logicalName);
  };

  const chooseField = (attribute: AttributeMetadataItem): void => {
    if (!table || !onSelectField) {
      return;
    }
    onSelectField(buildFieldPath(root, segments, tableRef(table), attribute));
  };

  const chooseRecord = (): void => {
    if (!table || !onSelectRecord) {
      return;
    }
    onSelectRecord(buildRecordPath(root, segments, tableRef(table)));
  };

  const canChooseCurrentRecord = mode === "record" || (mode === "recipient" && table?.isActivityParty === true);
  const allowedTypes = allowedFieldTypes && allowedFieldTypes.length > 0
    ? new Set(allowedFieldTypes.map((item) => item.toLowerCase()))
    : undefined;
  const visibleAttributes = (table?.attributes || [])
    .filter((attribute) => !allowedTypes || allowedTypes.has(attribute.attributeType.toLowerCase()))
    .filter((attribute) => matches(search, attribute.displayName, attribute.logicalName, attribute.schemaName));
  const visibleRelationships = (table?.relationships || []).filter((relationship) =>
    matches(search, relationship.displayName, relationship.schemaName, relationship.toEntity));
  const visibleCollections = (table?.collections || []).filter((relationship) =>
    matches(search, relationship.displayName, relationship.schemaName, relationship.toEntity));

  return (
    <div className="landen-email-dialog-backdrop landen-path-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-path-picker" role="dialog" aria-modal="true" aria-label={title}>
        <div className="landen-email-dialog__header landen-path-picker__header">
          <div>
            <h2>{title}</h2>
            <div className="landen-path-picker__crumbs">
              {history.map((item, index) => (
                <React.Fragment key={`${item.logicalName}-${index}`}>
                  {index > 0 && <span aria-hidden="true">›</span>}
                  <button type="button" onClick={() => void goToCrumb(index)}>{item.displayName}</button>
                </React.Fragment>
              ))}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>

        <div className="landen-path-picker__search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            placeholder="Search"
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {error && <p className="landen-email-dialog__error" role="alert">{error}</p>}
        {loading && <div className="landen-path-picker__loading">Loading available fields…</div>}

        {!loading && table && (
          <div className="landen-path-picker__body">
            {canChooseCurrentRecord && (
              <button className="landen-path-picker__use-record" type="button" onClick={chooseRecord}>
                <span className="landen-path-picker__icon">◎</span>
                <span>
                  <strong>Use {table.displayName}</strong>
                  <small>{mode === "recipient" ? "Use this record as an email party" : "Use this record for Regarding"}</small>
                </span>
              </button>
            )}

            {mode === "field" && visibleAttributes.length > 0 && (
              <div className="landen-path-picker__group">
                <h3>Fields</h3>
                {visibleAttributes.map((attribute) => (
                  <button
                    type="button"
                    className="landen-path-picker__row"
                    key={attribute.logicalName}
                    onClick={() => chooseField(attribute)}
                  >
                    <span className="landen-path-picker__field-icon">{attribute.attributeType === "Image" ? "▧" : "Abc"}</span>
                    <span className="landen-path-picker__row-text">
                      <strong>{attribute.displayName}</strong>
                      <small>{attribute.attributeType === "Image" ? "Image field" : "Field"}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {visibleRelationships.length > 0 && (
              <div className="landen-path-picker__group">
                <h3>Related records</h3>
                {visibleRelationships.map((relationship) => (
                  <button
                    type="button"
                    className="landen-path-picker__row"
                    key={`${relationship.schemaName}-${relationship.navigationProperty}`}
                    onClick={() => void navigate(relationship)}
                  >
                    <span className="landen-path-picker__relationship-icon">⌘</span>
                    <span className="landen-path-picker__row-text">
                      <strong>{relationship.displayName}</strong>
                      <small>Related record</small>
                    </span>
                    <span className="landen-path-picker__chevron">›</span>
                  </button>
                ))}
              </div>
            )}

            {visibleCollections.length > 0 && (
              <div className="landen-path-picker__group landen-path-picker__group--muted">
                <h3>Related records</h3>
                {visibleCollections.map((relationship) => (
                  <div className="landen-path-picker__row landen-path-picker__row--disabled" key={relationship.schemaName}>
                    <span className="landen-path-picker__relationship-icon">☷</span>
                    <span className="landen-path-picker__row-text">
                      <strong>{relationship.displayName.replace(/\s*\(collection\)\s*$/i, "")}</strong>
                      <small>Use a Related records value to combine or calculate values from these records.</small>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {mode === "recipient" && table.isActivityParty !== true && visibleRelationships.length === 0 && (
              <div className="landen-email-empty-state">
                <p>{table.displayName} cannot be used directly as an email recipient. Choose a related contact, user, or other record with an email address instead.</p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
