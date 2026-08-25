import * as React from "react";
import { EmailButtonBlock, RichTextDocument } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { TiptapTokenEditor, TiptapTokenEditorHandle } from "../richText/TiptapTokenEditor";

export interface ButtonBlockViewProps {
  block: EmailButtonBlock;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  isSelected?: boolean;
  onFocus: () => void;
  onBlur?: () => void;
  onChange: (label: RichTextDocument) => void;
  editorRef?: (handle: TiptapTokenEditorHandle | null) => void;
}

export const ButtonBlockView: React.FC<ButtonBlockViewProps> = ({
  block,
  definitions,
  disabled,
  isSelected,
  onFocus,
  onBlur,
  onChange,
  editorRef,
}) => {
  return (
    <div className={`landen-email-body-editor__rich-preview landen-email-body-editor__rich-preview--button is-${block.align}`}>
      <div
        className="landen-email-body-editor__button-shell"
        style={{
          backgroundColor: block.backgroundColor,
          border: `${block.borderWidth}px solid ${block.borderColor}`,
          borderRadius: `${block.borderRadius}px`,
          color: block.color,
          display: "inline-block",
          fontSize: `${block.fontSize}px`,
          fontWeight: 600,
          padding: `${block.verticalPadding}px ${block.horizontalPadding}px`,
          textDecoration: "none",
        }}
      >
        <TiptapTokenEditor
          ref={editorRef}
          value={block.label}
          definitions={definitions}
          disabled={disabled}
          variant="button"
          placeholder="Button text"
          showToolbar={Boolean(isSelected)}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={onChange}
        />
      </div>
    </div>
  );
};
