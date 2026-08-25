import * as React from "react";
import { EmailColumn } from "../../core/ast/types";

export interface CanvasColumnProps {
  column: EmailColumn;
  columnIndex: number;
  isSelected: boolean;
  isDynamicDropTarget?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  onDragOver?: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (event: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

export const CanvasColumn: React.FC<CanvasColumnProps> = ({
  column,
  columnIndex,
  isSelected,
  isDynamicDropTarget,
  disabled,
  onSelect,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}) => {
  return (
    <div
      className={`landen-email-body-editor__column${isSelected ? " is-selected" : ""}${isDynamicDropTarget ? " is-dynamic-drop" : ""}`}
      style={{
        backgroundColor: column.backgroundColor ?? undefined,
        padding: `${column.padding.top}px ${column.padding.right}px ${column.padding.bottom}px ${column.padding.left}px`,
        verticalAlign: column.verticalAlign,
        width: typeof column.width === "number" && Number.isFinite(column.width) ? `${column.width}%` : "100%",
      }}
      data-column-id={column.id}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('[contenteditable="true"], input, textarea, select, button, a, [role="button"]')) return;
        onSelect();
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span className="landen-email-body-editor__column-label">Column {columnIndex + 1}</span>
      {column.blocks.length > 0 ? (
        children
      ) : (
        <div className="landen-email-body-editor__empty-column">
          <strong>Drop content here</strong>
          <small>Drop a block or a personalized value.</small>
        </div>
      )}
    </div>
  );
};
