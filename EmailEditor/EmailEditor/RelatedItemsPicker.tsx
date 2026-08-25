import * as React from "react";
import {
  AttributeMetadataItem,
  DataverseAuthoringService,
  RelationshipMetadataItem,
  TableMetadataItem,
  buildRecordPath,
} from "./dataverseMetadata";
import {
  NavigationSegment,
  RelatedItemsAggregation,
  RelatedItemsSource,
  TableReference,
} from "./types";

export interface RelatedItemsPickerProps {
  service: DataverseAuthoringService;
  root: TableReference;
  initialSource?: RelatedItemsSource;
  onCancel: () => void;
  onSelect: (source: RelatedItemsSource, suggestedAggregation?: RelatedItemsAggregation) => void;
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

function cleanCollectionName(value: string): string {
  return value.replace(/\s*\(collection\)\s*$/i, "");
}

function matches(search: string, ...values: Array<string | undefined>): boolean {
  if (!search.trim()) return true;
  const needle = search.trim().toLowerCase();
  return values.some((value) => (value || "").toLowerCase().includes(needle));
}

export const RelatedItemsPicker: React.FC<RelatedItemsPickerProps> = ({
  service,
  root,
  initialSource,
  onCancel,
  onSelect,
}) => {
  const initialSegments = initialSource?.parentPath.segments || [];
  const [segments, setSegments] = React.useState<NavigationSegment[]>(initialSegments);
  const [history, setHistory] = React.useState<TableReference[]>([root]);
  const [table, setTable] = React.useState<TableMetadataItem>();
  const [selectedCollection, setSelectedCollection] = React.useState<RelationshipMetadataItem>();
  const [itemTable, setItemTable] = React.useState<TableMetadataItem>();
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    const initialize = async (): Promise<void> => {
      setLoading(true);
      setError("");
      try {
        let current = await service.getTable(root.logicalName);
        const nextHistory: TableReference[] = [tableRef(current)];
        for (const segment of initialSegments) {
          current = await service.getTable(segment.toEntity);
          nextHistory.push(tableRef(current));
        }
        let initialRelationship: RelationshipMetadataItem | undefined;
        let initialItemTable: TableMetadataItem | undefined;
        if (initialSource?.relationship?.schemaName) {
          initialRelationship = current.collections.find((relationship) =>
            relationship.schemaName === initialSource.relationship.schemaName);
          if (initialRelationship) {
            initialItemTable = await service.getTable(initialRelationship.toEntity);
          }
        }
        if (!cancelled) {
          setHistory(nextHistory);
          setTable(current);
          setSelectedCollection(initialRelationship);
          setItemTable(initialItemTable);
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
  }, [initialSource, root.logicalName, service]);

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

  const navigateParent = async (relationship: RelationshipMetadataItem): Promise<void> => {
    setLoading(true);
    setError("");
    try {
      const target = await service.getTable(relationship.toEntity);
      setSegments((current) => [...current, relationshipSegment(relationship, target)]);
      setHistory((current) => [...current, tableRef(target)]);
      setTable(target);
      setSelectedCollection(undefined);
      setItemTable(undefined);
      setSearch("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load that related record.");
    } finally {
      setLoading(false);
    }
  };

  const goToCrumb = async (index: number): Promise<void> => {
    const target = history[index];
    if (!target) return;
    setLoading(true);
    setError("");
    try {
      const loaded = await service.getTable(target.logicalName);
      setSegments((current) => current.slice(0, index));
      setHistory((current) => current.slice(0, index + 1));
      setTable(loaded);
      setSelectedCollection(undefined);
      setItemTable(undefined);
      setSearch("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load available fields and relationships.");
    } finally {
      setLoading(false);
    }
  };

  const chooseCollection = async (relationship: RelationshipMetadataItem): Promise<void> => {
    setLoading(true);
    setError("");
    try {
      const target = await service.getTable(relationship.toEntity);
      setSelectedCollection(relationship);
      setItemTable(target);
      setSearch("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load those related records.");
    } finally {
      setLoading(false);
    }
  };

  const buildSource = (attribute?: AttributeMetadataItem): RelatedItemsSource | undefined => {
    if (!table || !selectedCollection || !itemTable) return undefined;
    const parent = tableRef(table);
    const child = tableRef(itemTable);
    const parentPath = buildRecordPath(root, segments, parent);
    const relationshipLabel = cleanCollectionName(selectedCollection.displayName) || child.displayName;
    const leafLabel = attribute?.displayName || "Record count";
    return {
      parentPath,
      relationship: {
        schemaName: selectedCollection.schemaName,
        displayName: relationshipLabel,
        fromEntity: selectedCollection.fromEntity,
        toEntity: selectedCollection.toEntity,
        toEntitySetName: child.entitySetName,
        navigationProperty: selectedCollection.navigationProperty,
        lookupAttribute: selectedCollection.lookupAttribute,
      },
      itemTable: child,
      attributeLogicalName: attribute?.logicalName,
      attributeDisplayName: attribute?.displayName,
      attributeType: attribute?.attributeType,
      displayPath: `${parentPath.displayPath} > ${relationshipLabel} > ${leafLabel}`,
    };
  };

  const visibleParents = (table?.relationships || []).filter((relationship) =>
    matches(search, relationship.displayName, relationship.toEntity));
  const visibleCollections = (table?.collections || []).filter((relationship) =>
    matches(search, cleanCollectionName(relationship.displayName), relationship.toEntity));
  const visibleFields = (itemTable?.attributes || [])
    .filter((attribute) => attribute.attributeType !== "Image")
    .filter((attribute) => matches(search, attribute.displayName));

  return (
    <div className="landen-email-dialog-backdrop landen-path-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-path-picker landen-related-items-picker" role="dialog" aria-modal="true" aria-label="Choose related records">
        <div className="landen-email-dialog__header landen-path-picker__header">
          <div>
            <h2>{selectedCollection ? `Choose a value from ${cleanCollectionName(selectedCollection.displayName)}` : "Choose related records"}</h2>
            <div className="landen-path-picker__crumbs">
              {history.map((item, index) => (
                <React.Fragment key={`${item.logicalName}-${index}`}>
                  {index > 0 && <span aria-hidden="true">›</span>}
                  <button type="button" disabled={Boolean(selectedCollection)} onClick={() => void goToCrumb(index)}>{item.displayName}</button>
                </React.Fragment>
              ))}
              {selectedCollection && <><span aria-hidden="true">›</span><button type="button" onClick={() => { setSelectedCollection(undefined); setItemTable(undefined); setSearch(""); }}>{cleanCollectionName(selectedCollection.displayName)}</button></>}
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>

        <div className="landen-path-picker__search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={search} placeholder={selectedCollection ? "Search fields" : "Search related records"} autoFocus onChange={(event) => setSearch(event.target.value)} />
        </div>

        {error && <p className="landen-email-dialog__error" role="alert">{error}</p>}
        {loading && <div className="landen-path-picker__loading">Loading available fields…</div>}

        {!loading && table && !selectedCollection && (
          <div className="landen-path-picker__body">
            {visibleCollections.length > 0 && (
              <div className="landen-path-picker__group">
                <h3>Related records</h3>
                {visibleCollections.map((relationship) => (
                  <button type="button" className="landen-path-picker__row" key={`${relationship.schemaName}-${relationship.navigationProperty}`} onClick={() => void chooseCollection(relationship)}>
                    <span className="landen-path-picker__relationship-icon">☷</span>
                    <span className="landen-path-picker__row-text"><strong>{cleanCollectionName(relationship.displayName)}</strong><small>Multiple records related to this one</small></span>
                    <span className="landen-path-picker__chevron">›</span>
                  </button>
                ))}
              </div>
            )}

            {visibleParents.length > 0 && (
              <div className="landen-path-picker__group">
                <h3>Start from a related record</h3>
                {visibleParents.map((relationship) => (
                  <button type="button" className="landen-path-picker__row" key={`${relationship.schemaName}-${relationship.navigationProperty}`} onClick={() => void navigateParent(relationship)}>
                    <span className="landen-path-picker__relationship-icon">⌘</span>
                    <span className="landen-path-picker__row-text"><strong>{relationship.displayName}</strong><small>Follow this record, then choose its related records</small></span>
                    <span className="landen-path-picker__chevron">›</span>
                  </button>
                ))}
              </div>
            )}

            {visibleCollections.length === 0 && visibleParents.length === 0 && (
              <div className="landen-email-empty-state"><p>No related records are available from this record.</p></div>
            )}
          </div>
        )}

        {!loading && selectedCollection && itemTable && (
          <div className="landen-path-picker__body">
            <button className="landen-path-picker__use-record" type="button" onClick={() => {
              const source = buildSource();
              if (source) onSelect(source, "count");
            }}>
              <span className="landen-path-picker__icon">#</span>
              <span><strong>Count {cleanCollectionName(selectedCollection.displayName)}</strong><small>Return the number of matching related records</small></span>
            </button>

            {visibleFields.length > 0 && (
              <div className="landen-path-picker__group">
                <h3>Choose a value from each related record</h3>
                {visibleFields.map((attribute) => (
                  <button type="button" className="landen-path-picker__row" key={attribute.logicalName} onClick={() => {
                    const source = buildSource(attribute);
                    if (source) onSelect(source, "join");
                  }}>
                    <span className="landen-path-picker__field-icon">Abc</span>
                    <span className="landen-path-picker__row-text"><strong>{attribute.displayName}</strong><small>Combine or calculate this field across the related records</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
