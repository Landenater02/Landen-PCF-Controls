import * as React from "react";
import { EmailBlock, EmailColumn, EmailDesignSettings, EmailRow } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { BlockSettings } from "./BlockSettings";
import { RowColumnSettings } from "./RowColumnSettings";
import { DocumentSettings } from "./DocumentSettings";

export interface InspectorPanelProps {
  selectedBlock?: EmailBlock;
  selectedColumn?: EmailColumn;
  selectedRow?: EmailRow;
  designSettings: EmailDesignSettings;
  definitions: DynamicContentDefinition[];
  disabled?: boolean;
  activeTab?: "settings" | "dynamic";
  dynamicContentTab?: React.ReactNode;
  onTabChange?: (tab: "settings" | "dynamic") => void;
  onUpdateBlock: (updated: EmailBlock) => void;
  onUpdateRow: (rowId: string, updater: (row: EmailRow) => EmailRow) => void;
  onUpdateColumn: (columnId: string, updater: (column: EmailColumn) => EmailColumn) => void;
  onUpdateSettings: (settings: EmailDesignSettings) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedBlock,
  selectedColumn,
  selectedRow,
  designSettings,
  definitions,
  disabled,
  activeTab = "settings",
  dynamicContentTab,
  onTabChange,
  onUpdateBlock,
  onUpdateRow,
  onUpdateColumn,
  onUpdateSettings,
}) => {
  const [tab, setTab] = React.useState<"settings" | "dynamic">(activeTab);

  const currentTab = onTabChange ? activeTab : tab;
  const setEffectiveTab = (t: "settings" | "dynamic") => {
    setTab(t);
    onTabChange?.(t);
  };

  return (
    <aside className="landen-email-body-editor__inspector landen-email-body-editor__sidepane" aria-label="Email authoring side pane">
      <div className="landen-inspector-tabs" role="tablist" aria-label="Inspector tabs">
        <button
          type="button"
          role="tab"
          aria-selected={currentTab === "settings"}
          className={currentTab === "settings" ? "active" : ""}
          onClick={() => setEffectiveTab("settings")}
        >
          Settings
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={currentTab === "dynamic"}
          className={currentTab === "dynamic" ? "active" : ""}
          onClick={() => setEffectiveTab("dynamic")}
        >
          Dynamic content
        </button>
      </div>

      {currentTab === "settings" ? (
        <div className="landen-inspector-content" role="tabpanel">
          {selectedBlock ? (
            <BlockSettings
              block={selectedBlock}
              definitions={definitions}
              disabled={disabled}
              onChange={onUpdateBlock}
            />
          ) : (
            <div className="landen-inspector-empty">
              <span className="landen-inspector-empty__icon" aria-hidden="true">👆</span>
              <div>
                <strong>No block selected</strong>
                <p>Click on any content block on the canvas to inspect and edit its properties.</p>
              </div>
            </div>
          )}

          <RowColumnSettings
            selectedRow={selectedRow}
            selectedColumn={selectedColumn}
            disabled={disabled}
            onUpdateRow={onUpdateRow}
            onUpdateColumn={onUpdateColumn}
          />

          <DocumentSettings
            settings={designSettings}
            disabled={disabled}
            onChange={onUpdateSettings}
          />
        </div>
      ) : (
        <div className="landen-inspector-content" role="tabpanel">
          {dynamicContentTab}
        </div>
      )}
    </aside>
  );
};
