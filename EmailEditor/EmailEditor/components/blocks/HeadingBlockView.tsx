import * as React from "react";
import { EmailHeadingBlock, RichTextDocument } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { TiptapTokenEditor, TiptapTokenEditorHandle } from "../richText/TiptapTokenEditor";

export interface HeadingBlockViewProps {
  block: EmailHeadingBlock;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  isSelected?: boolean;
  onFocus: () => void;
  onBlur?: () => void;
  onChange: (content: RichTextDocument) => void;
  editorRef?: (handle: TiptapTokenEditorHandle | null) => void;
}

export const HeadingBlockView: React.FC<HeadingBlockViewProps> = ({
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
      className={`landen-email-body-editor__rich-preview landen-email-body-editor__rich-preview--heading is-${block.align}`}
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
        variant="heading"
        placeholder="Heading..."
        showToolbar={Boolean(isSelected)}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={onChange}
      />
    </div>
  );
};
