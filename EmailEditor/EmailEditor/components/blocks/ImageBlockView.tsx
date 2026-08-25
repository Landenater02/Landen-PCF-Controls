import * as React from "react";
import { EmailImageBlock } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { dynamicImagePlaceholderUrl } from "../../core/compiler/sanitize";

export interface ImageBlockViewProps {
  block: EmailImageBlock;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  onSelectBlock?: () => void;
}

export const ImageBlockView: React.FC<ImageBlockViewProps> = ({
  block,
  definitions,
  disabled,
  onSelectBlock,
}) => {
  let displaySrc = block.src.trim();
  let isDynamic = false;
  let dynamicDef: DynamicContentDefinition | undefined;

  if (displaySrc.startsWith("{{") && displaySrc.endsWith("}}")) {
    const tokenKey = displaySrc.slice(2, -2).trim().toLowerCase();
    dynamicDef = definitions.find((d) => d.key.toLowerCase() === tokenKey);
    if (dynamicDef) {
      isDynamic = true;
      displaySrc = dynamicImagePlaceholderUrl(dynamicDef);
    }
  }

  if (isDynamic && dynamicDef) {
    return (
      <div
        className={`landen-email-body-editor__image-preview is-dynamic is-${block.align}`}
        onClick={onSelectBlock}
      >
        <img
          src={displaySrc}
          alt={block.alt || dynamicDef.displayName}
          style={{ width: `${block.width}px` }}
        />
        <span>
          <strong>{dynamicDef.displayName}</strong>
          <small>{dynamicDef.sourcePath || "Dynamic image"}</small>
          <code>{`{{${dynamicDef.key}}}`}</code>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`landen-email-body-editor__image-preview is-${block.align}`}
      onClick={onSelectBlock}
    >
      {displaySrc ? (
        <img
          src={displaySrc}
          alt={block.alt || "Email image"}
          style={{
            border: 0,
            display: "inline-block",
            height: "auto",
            maxWidth: "100%",
            width: `${block.width}px`,
          }}
        />
      ) : (
        <div className="landen-email-body-editor__empty-image">
          <span className="landen-email-body-editor__image-glyph" aria-hidden="true">IMG</span>
          <strong>No image selected</strong>
          <small>Set an image URL or personalized image in Settings.</small>
        </div>
      )}
    </div>
  );
};
