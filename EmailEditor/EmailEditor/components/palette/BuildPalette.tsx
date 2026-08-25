import * as React from "react";
import { EmailBlockType } from "../../core/ast/types";

const BLOCK_PALETTE: readonly {
  type: EmailBlockType;
  label: string;
  description: string;
}[] = [
  { type: "paragraph", label: "Text", description: "Formatted paragraphs and lists" },
  { type: "heading", label: "Heading", description: "A title or section heading" },
  { type: "button", label: "Button", description: "A linked call to action" },
  { type: "image", label: "Image", description: "A static or personalized image" },
  { type: "divider", label: "Divider", description: "A horizontal rule" },
  { type: "spacer", label: "Spacer", description: "Adjustable vertical space" },
  { type: "html", label: "HTML", description: "Raw HTML with personalized values" },
];

export interface BuildPaletteProps {
  disabled?: boolean;
  onAddBlock: (type: EmailBlockType) => void;
  onAddRow: (columns: number) => void;
  onDragStartBlock?: (event: React.DragEvent<HTMLButtonElement>, type: EmailBlockType, label: string) => void;
  onDragEndBlock?: () => void;
}

export const BuildPalette: React.FC<BuildPaletteProps> = ({
  disabled,
  onAddBlock,
  onAddRow,
  onDragStartBlock,
  onDragEndBlock,
}) => {
  return (
    <aside className="landen-email-body-editor__palette" aria-label="Email content tools">
      <header>
        <span className="landen-email-body-editor__eyebrow">Build</span>
        <h3>Content</h3>
        <p>Click or drag a block into the email.</p>
      </header>

      <div className="landen-email-body-editor__palette-grid" role="list">
        {BLOCK_PALETTE.map((item) => (
          <button
            key={item.type}
            type="button"
            className={`landen-email-body-editor__palette-item is-${item.type}`}
            disabled={disabled}
            draggable={!disabled}
            title={item.description}
            aria-label={`${item.label} ${item.description}`}
            onClick={() => onAddBlock(item.type)}
            onDragStart={(event) => onDragStartBlock?.(event, item.type, item.label)}
            onDragEnd={onDragEndBlock}
          >
            <span aria-hidden="true">
              {item.type === "paragraph" && "T"}
              {item.type === "heading" && "H"}
              {item.type === "button" && "B"}
              {item.type === "image" && "IMG"}
              {item.type === "divider" && "D"}
              {item.type === "spacer" && "S"}
              {item.type === "html" && "<>"}
            </span>
            <strong>{item.label}</strong>
            <small>{item.description}</small>
          </button>
        ))}
      </div>

      <div className="landen-email-body-editor__row-picker">
        <h4>Layout rows</h4>
        <p>Add a row after the current selection.</p>
        <div>
          <button
            type="button"
            disabled={disabled}
            aria-label="Add 1 column row"
            onClick={() => onAddRow(1)}
          >
            <span aria-hidden="true"><i /></span>
            1 column
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label="Add 2 columns row"
            onClick={() => onAddRow(2)}
          >
            <span aria-hidden="true"><i /><i /></span>
            2 columns
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label="Add 3 columns row"
            onClick={() => onAddRow(3)}
          >
            <span aria-hidden="true"><i /><i /><i /></span>
            3 columns
          </button>
        </div>
      </div>
    </aside>
  );
};
