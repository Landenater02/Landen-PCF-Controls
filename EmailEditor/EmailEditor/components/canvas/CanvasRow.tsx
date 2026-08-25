import * as React from "react";
import { EmailRow } from "../../core/ast/types";

export interface CanvasRowProps {
  row: EmailRow;
  rowIndex: number;
  totalRows: number;
  contentBackgroundColor: string;
  defaultRowBackgroundColor: string;
  disabled?: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}

export const CanvasRow: React.FC<CanvasRowProps> = ({
  row,
  rowIndex,
  totalRows,
  contentBackgroundColor,
  defaultRowBackgroundColor,
  disabled,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
  children,
}) => {
  return (
    <section
      className="landen-email-body-editor__row"
      data-row-id={row.id}
      role="region"
      aria-label={`Email Row ${rowIndex + 1}`}
      style={{
        backgroundColor: row.backgroundColor ?? defaultRowBackgroundColor,
        padding: `${row.padding.top}px ${row.padding.right}px ${row.padding.bottom}px ${row.padding.left}px`,
      }}
    >
      <div className="landen-email-body-editor__row-controls">
        <span>
          Row {rowIndex + 1} / {row.columns.length} {row.columns.length === 1 ? "column" : "columns"}
        </span>
        <div>
          <button
            type="button"
            title="Move row up"
            aria-label={`Move row ${rowIndex + 1} up`}
            disabled={disabled || rowIndex === 0}
            onClick={onMoveUp}
          >
            Up
          </button>
          <button
            type="button"
            title="Move row down"
            aria-label={`Move row ${rowIndex + 1} down`}
            disabled={disabled || rowIndex === totalRows - 1}
            onClick={onMoveDown}
          >
            Down
          </button>
          <button
            type="button"
            title="Duplicate row"
            aria-label={`Duplicate row ${rowIndex + 1}`}
            disabled={disabled}
            onClick={onDuplicate}
          >
            Duplicate
          </button>
          <button
            type="button"
            title="Delete row"
            aria-label={`Delete row ${rowIndex + 1}`}
            disabled={disabled}
            onClick={onDelete}
          >
            Delete
          </button>
        </div>
      </div>
      <div
        className="landen-email-body-editor__columns"
        style={{
          backgroundColor: contentBackgroundColor,
        }}
      >
        {children}
      </div>
    </section>
  );
};
