import * as React from "react";
import { EmailBlock } from "../../core/ast/types";

export interface CanvasBlockWrapperProps {
  block: EmailBlock;
  isSelected: boolean;
  isDragging?: boolean;
  disabled?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onSelect: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart?: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: () => void;
  children: React.ReactNode;
}

export const CanvasBlockWrapper: React.FC<CanvasBlockWrapperProps> = ({
  block,
  isSelected,
  isDragging,
  disabled,
  canMoveUp,
  canMoveDown,
  onSelect,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
  onDragStart,
  onDragEnd,
  children,
}) => {
  const blockTypeLabel = block.type === "html" ? "HTML" : block.type.charAt(0).toUpperCase() + block.type.slice(1);

  return (
    <article
      className={`landen-email-body-editor__block is-${block.type}${isSelected ? " is-selected" : ""}${isDragging ? " is-dragging" : ""}`}
      data-block-id={block.id}
      tabIndex={0}
      role="region"
      aria-label={`${blockTypeLabel} block`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <div className="landen-email-body-editor__block-controls">
        <button
          type="button"
          className="landen-email-body-editor__drag-handle"
          title="Drag to move this block"
          aria-label="Drag to move this block"
          draggable={!disabled}
          disabled={disabled}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          Move
        </button>
        <span>{blockTypeLabel}</span>
        <div>
          <button
            type="button"
            title="Move up"
            aria-label="Move block up"
            disabled={disabled || !canMoveUp}
            onClick={(e) => {
              e.stopPropagation();
              onMoveUp();
            }}
          >
            Up
          </button>
          <button
            type="button"
            title="Move down"
            aria-label="Move block down"
            disabled={disabled || !canMoveDown}
            onClick={(e) => {
              e.stopPropagation();
              onMoveDown();
            }}
          >
            Down
          </button>
          <button
            type="button"
            title="Duplicate"
            aria-label="Duplicate block"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            title="Delete"
            aria-label="Delete block"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <div
        className="landen-email-body-editor__block-content"
        style={{
          padding: `${block.padding.top}px ${block.padding.right}px ${block.padding.bottom}px ${block.padding.left}px`,
        }}
      >
        {children}
      </div>
    </article>
  );
};
