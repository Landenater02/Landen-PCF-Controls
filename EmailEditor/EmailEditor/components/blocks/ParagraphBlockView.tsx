import * as React from "react";
import { EmailParagraphBlock, RichTextDocument } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { TiptapTokenEditor, TiptapTokenEditorHandle } from "../richText/TiptapTokenEditor";

export interface ParagraphBlockViewProps {
  block: EmailParagraphBlock;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  isSelected?: boolean;
  onFocus: () => void;
  onBlur?: () => void;
  onChange: (content: RichTextDocument) => void;
  editorRef?: (handle: TiptapTokenEditorHandle | null) => void;
}

export const ParagraphBlockView: React.FC<ParagraphBlockViewProps> = ({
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
    <div
      className={`landen-email-body-editor__rich-preview landen-email-body-editor__rich-preview--paragraph is-${block.align}`}
      style={{
        color: block.color,
        fontSize: `${block.fontSize}px`,
        lineHeight: block.lineHeight,
      }}
    >
      <TiptapTokenEditor
        ref={editorRef}
        value={block.content}
        definitions={definitions}
        disabled={disabled}
        variant="paragraph"
        placeholder="Write email copy here..."
        showToolbar={Boolean(isSelected)}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={onChange}
      />
    </div>
  );
};
