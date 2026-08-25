import * as React from "react";
import { EmailSpacerBlock } from "../../core/ast/types";

export interface SpacerBlockViewProps {
  block: EmailSpacerBlock;
}

export const SpacerBlockView: React.FC<SpacerBlockViewProps> = ({ block }) => {
  return (
    <div
      className="landen-email-body-editor__spacer"
      style={{
        height: `${block.height}px`,
        lineHeight: `${block.height}px`,
      }}
      aria-hidden="true"
    >
      Spacer ({block.height}px)
    </div>
  );
};
