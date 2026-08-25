import * as React from "react";
import { EmailColumn, EmailRow } from "../../core/ast/types";
import { SpacingControls } from "./SpacingControls";

export interface RowColumnSettingsProps {
  selectedRow?: EmailRow;
  selectedColumn?: EmailColumn;
  disabled?: boolean;
  onUpdateRow: (rowId: string, updater: (row: EmailRow) => EmailRow) => void;
  onUpdateColumn: (columnId: string, updater: (column: EmailColumn) => EmailColumn) => void;
}

export const RowColumnSettings: React.FC<RowColumnSettingsProps> = ({
  selectedRow,
  selectedColumn,
  disabled,
  onUpdateRow,
  onUpdateColumn,
}) => {
  return (
    <>
      {selectedColumn && (
        <details className="landen-email-body-editor__inspector-group" open>
          <summary>Column</summary>
          <div className="landen-email-body-editor__inspector-section">
            <label className="landen-email-body-editor__field">
              <span>Vertical alignment</span>
              <select
                value={selectedColumn.verticalAlign}
                disabled={disabled}
                aria-label="Column vertical alignment"
                onChange={(e) => onUpdateColumn(selectedColumn.id, (col) => ({
                  ...col,
                  verticalAlign: e.target.value as "top" | "middle" | "bottom",
                }))}
              >
                <option value="top">Top</option>
                <option value="middle">Middle</option>
                <option value="bottom">Bottom</option>
              </select>
            </label>
            <SpacingControls
              value={selectedColumn.padding}
              disabled={disabled}
              onChange={(padding) => onUpdateColumn(selectedColumn.id, (col) => ({ ...col, padding }))}
            />
          </div>
        </details>
      )}

      {selectedRow && (
        <details className="landen-email-body-editor__inspector-group" open>
          <summary>Row</summary>
          <div className="landen-email-body-editor__inspector-section">
            <label className="landen-email-body-editor__field">
              <span>Background color</span>
              <span className="landen-email-body-editor__color-input">
                <input
                  type="color"
                  value={selectedRow.backgroundColor || "#f3f2f1"}
                  disabled={disabled}
                  aria-label="Row background color"
                  onChange={(e) => onUpdateRow(selectedRow.id, (row) => ({
                    ...row,
                    backgroundColor: e.target.value,
                  }))}
                />
                <input
                  type="text"
                  value={selectedRow.backgroundColor || "#f3f2f1"}
                  disabled={disabled}
                  aria-label="Row background color hex"
                  onChange={(e) => onUpdateRow(selectedRow.id, (row) => ({
                    ...row,
                    backgroundColor: e.target.value,
                  }))}
                />
              </span>
            </label>
            <SpacingControls
              value={selectedRow.padding}
              disabled={disabled}
              onChange={(padding) => onUpdateRow(selectedRow.id, (row) => ({ ...row, padding }))}
            />
          </div>
        </details>
      )}
    </>
  );
};
