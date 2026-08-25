import * as React from "react";
import { EmailDividerBlock } from "../../core/ast/types";

export interface DividerBlockViewProps {
  block: EmailDividerBlock;
}

export const DividerBlockView: React.FC<DividerBlockViewProps> = ({ block }) => {
  return (
    <div className="landen-email-body-editor__divider">
      <hr
        style={{
          borderTop: `${block.thickness}px ${block.style} ${block.color}`,
          display: "block",
          width: "100%",
        }}
      />
    </div>
  );
};
