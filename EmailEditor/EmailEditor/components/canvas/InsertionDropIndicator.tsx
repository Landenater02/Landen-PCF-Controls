import * as React from "react";
import { BlockDrag, blockDropEffect, hasBlockDrag, readBlockDrag } from "../../core";

export interface InsertionDropIndicatorProps {
  active: boolean;
  disabled?: boolean;
  drag?: BlockDrag;
  onActiveChange: (active: boolean) => void;
  onInsert: (drag: BlockDrag) => void;
}

export const InsertionDropIndicator: React.FC<InsertionDropIndicatorProps> = ({
  active,
  disabled,
  drag,
  onActiveChange,
  onInsert,
}) => {
  return (
    <div
      className={`landen-email-body-editor__insertion${drag ? " is-drag-mode" : ""}${active ? " is-active" : ""}`}
      aria-hidden="true"
      onDragEnter={(event) => {
        if (!disabled && (drag || hasBlockDrag(event.dataTransfer))) {
          event.preventDefault();
          onActiveChange(true);
        }
      }}
      onDragOver={(event) => {
        if (!disabled && (drag || hasBlockDrag(event.dataTransfer))) {
          event.preventDefault();
          event.dataTransfer.dropEffect = blockDropEffect(event.dataTransfer, drag);
          onActiveChange(true);
        }
      }}
      onDragLeave={(event) => {
        const related = event.relatedTarget as Node | null;
        if (!related || !event.currentTarget.contains(related)) {
          onActiveChange(false);
        }
      }}
      onDrop={(event) => {
        if (disabled) return;
        const dropped = readBlockDrag(event.dataTransfer) ?? drag;
        if (!dropped) return;
        event.preventDefault();
        event.stopPropagation();
        onActiveChange(false);
        onInsert(dropped);
      }}
    >
      <span>Drop here</span>
    </div>
  );
};
