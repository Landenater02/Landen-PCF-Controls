import * as React from "react";
import { EmailHtmlBlock } from "../../core/ast/types";
import { sanitizeEmailHtmlFragment } from "../../core/compiler/sanitize";

export interface HtmlBlockViewProps {
  block: EmailHtmlBlock;
  onSelectBlock?: () => void;
}

export const HtmlBlockView: React.FC<HtmlBlockViewProps> = ({
  block,
  onSelectBlock,
}) => {
  const sanitized = sanitizeEmailHtmlFragment(block.html || "");
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#242424;font-size:14px;}</style></head><body>${sanitized}</body></html>`;

  return (
    <div
      className="landen-email-body-editor__html-preview"
      aria-label="HTML rendered preview"
      onClick={onSelectBlock}
    >
      <div className="landen-email-body-editor__html-label">
        <strong>HTML block</strong>
        <small>Preview rendered below</small>
      </div>
      <iframe
        className="landen-email-body-editor__html-preview-frame"
        title="Rendered HTML block preview"
        srcDoc={srcDoc}
        sandbox="allow-same-origin"
      />
    </div>
  );
};
