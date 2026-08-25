import * as React from "react";
import { EmailAlignment, EmailBlock } from "../../core/ast/types";
import { DynamicContentDefinition } from "../../types";
import { SpacingControls } from "./SpacingControls";
import { AtomicTokenInput } from "../common/AtomicTokenInput";

export interface BlockSettingsProps {
  block: EmailBlock;
  definitions: DynamicContentDefinition[];
  disabled?: boolean;
  onChange: (updated: EmailBlock) => void;
}

export const BlockSettings: React.FC<BlockSettingsProps> = ({
  block,
  definitions,
  disabled = false,
  onChange,
}) => {
  const commonSpacing = (
    <SpacingControls
      value={block.padding}
      disabled={disabled}
      onChange={(padding) => onChange({ ...block, padding })}
    />
  );

  const renderAlignment = (align: EmailAlignment, apply: (align: EmailAlignment) => void) => (
    <label className="landen-email-body-editor__field">
      <span>Alignment</span>
      <span className="landen-email-body-editor__segmented">
        <button
          type="button"
          className={align === "left" ? "is-active" : ""}
          disabled={disabled}
          onClick={() => apply("left")}
        >
          Left
        </button>
        <button
          type="button"
          className={align === "center" ? "is-active" : ""}
          disabled={disabled}
          onClick={() => apply("center")}
        >
          Center
        </button>
        <button
          type="button"
          className={align === "right" ? "is-active" : ""}
          disabled={disabled}
          onClick={() => apply("right")}
        >
          Right
        </button>
      </span>
    </label>
  );

  const renderColorInput = (label: string, value: string, apply: (color: string) => void) => {
    const color = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000";
    return (
      <label className="landen-email-body-editor__field">
        <span>{label}</span>
        <span className="landen-email-body-editor__color-input">
          <input
            type="color"
            value={color}
            disabled={disabled}
            aria-label={label}
            onChange={(e) => apply(e.target.value)}
          />
          <input
            type="text"
            value={value}
            disabled={disabled}
            aria-label={`${label} hex value`}
            onChange={(e) => apply(e.target.value)}
          />
        </span>
      </label>
    );
  };

  const renderNumberInput = (
    label: string,
    value: number,
    min: number,
    max: number,
    suffix: string,
    step = 1,
    apply: (val: number) => void,
  ) => (
    <label className="landen-email-body-editor__field">
      <span>{label}</span>
      <span className="landen-email-body-editor__number-input">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(e) => {
            const parsed = step < 1 ? Number.parseFloat(e.target.value) : Number.parseInt(e.target.value, 10);
            apply(Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : value);
          }}
        />
        {suffix && <em>{suffix}</em>}
      </span>
    </label>
  );

  if (block.type === "paragraph") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        {renderAlignment(block.align, (align) => onChange({ ...block, align }))}
        {renderColorInput("Text color", block.color, (color) => onChange({ ...block, color }))}
        {renderNumberInput("Font size", block.fontSize, 8, 96, "px", 1, (fontSize) => onChange({ ...block, fontSize }))}
        {renderNumberInput("Line height", block.lineHeight, 0.8, 3.0, "", 0.1, (lineHeight) => onChange({ ...block, lineHeight }))}
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "heading") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        <label className="landen-email-body-editor__field">
          <span>Heading level</span>
          <select
            value={block.level}
            disabled={disabled}
            aria-label="Heading level"
            onChange={(e) => onChange({
              ...block,
              level: (Number.parseInt(e.target.value, 10) || 2) as 1 | 2 | 3 | 4 | 5 | 6,
            })}
          >
            {[1, 2, 3, 4, 5, 6].map((lvl) => (
              <option key={lvl} value={lvl}>Heading {lvl}</option>
            ))}
          </select>
        </label>
        {renderAlignment(block.align, (align) => onChange({ ...block, align }))}
        {renderColorInput("Text color", block.color, (color) => onChange({ ...block, color }))}
        {renderNumberInput("Font size", block.fontSize, 10, 120, "px", 1, (fontSize) => onChange({ ...block, fontSize }))}
        {renderNumberInput("Line height", block.lineHeight, 0.8, 3.0, "", 0.1, (lineHeight) => onChange({ ...block, lineHeight }))}
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "button") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        <label className="landen-email-body-editor__field">
          <span>Link URL</span>
          <AtomicTokenInput
            value={block.href}
            definitions={definitions}
            disabled={disabled}
            ariaLabel="Button link destination"
            placeholder="https:// or personalized value"
            className="landen-email-body-editor__atomic-input"
            onChange={(href) => onChange({ ...block, href })}
          />
        </label>
        <label className="landen-email-body-editor__field">
          <span>Target</span>
          <select
            value={block.target}
            disabled={disabled}
            aria-label="Link open target"
            onChange={(e) => onChange({ ...block, target: e.target.value as "_blank" | "_self" })}
          >
            <option value="_blank">New window (_blank)</option>
            <option value="_self">Same tab (_self)</option>
          </select>
        </label>
        {renderAlignment(block.align, (align) => onChange({ ...block, align }))}
        {renderColorInput("Text color", block.color, (color) => onChange({ ...block, color }))}
        {renderColorInput("Button color", block.backgroundColor, (backgroundColor) => onChange({ ...block, backgroundColor }))}
        {renderColorInput("Border color", block.borderColor, (borderColor) => onChange({ ...block, borderColor }))}
        {renderNumberInput("Font size", block.fontSize, 8, 72, "px", 1, (fontSize) => onChange({ ...block, fontSize }))}
        {renderNumberInput("Corner radius", block.borderRadius, 0, 80, "px", 1, (borderRadius) => onChange({ ...block, borderRadius }))}
        {renderNumberInput("Border width", block.borderWidth, 0, 12, "px", 1, (borderWidth) => onChange({ ...block, borderWidth }))}
        {renderNumberInput("Horizontal padding", block.horizontalPadding, 0, 100, "px", 1, (horizontalPadding) => onChange({ ...block, horizontalPadding }))}
        {renderNumberInput("Vertical padding", block.verticalPadding, 0, 80, "px", 1, (verticalPadding) => onChange({ ...block, verticalPadding }))}
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "image") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        <label className="landen-email-body-editor__field">
          <span>Image source</span>
          <AtomicTokenInput
            value={block.src}
            definitions={definitions}
            disabled={disabled}
            ariaLabel="Image source URL"
            placeholder="https:// or personalized image"
            className="landen-email-body-editor__atomic-input"
            onChange={(src) => onChange({ ...block, src })}
          />
        </label>
        <label className="landen-email-body-editor__field">
          <span>Alternative text</span>
          <input
            type="text"
            value={block.alt}
            disabled={disabled}
            aria-label="Image alternative text"
            placeholder="Describe the image"
            onChange={(e) => onChange({ ...block, alt: e.target.value })}
          />
        </label>
        <label className="landen-email-body-editor__field">
          <span>Link URL</span>
          <AtomicTokenInput
            value={block.href || ""}
            definitions={definitions}
            disabled={disabled}
            ariaLabel="Image destination link"
            placeholder="Optional link"
            className="landen-email-body-editor__atomic-input"
            onChange={(href) => onChange({ ...block, href })}
          />
        </label>
        {renderAlignment(block.align, (align) => onChange({ ...block, align }))}
        {renderNumberInput("Image width", block.width, 10, 2400, "px", 1, (width) => onChange({ ...block, width }))}
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "divider") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        {renderColorInput("Line color", block.color, (color) => onChange({ ...block, color }))}
        {renderNumberInput("Thickness", block.thickness, 1, 20, "px", 1, (thickness) => onChange({ ...block, thickness }))}
        <label className="landen-email-body-editor__field">
          <span>Line style</span>
          <select
            value={block.style}
            disabled={disabled}
            aria-label="Divider line style"
            onChange={(e) => onChange({ ...block, style: e.target.value as "solid" | "dashed" | "dotted" })}
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
          </select>
        </label>
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "spacer") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        {renderNumberInput("Height", block.height, 4, 600, "px", 1, (height) => onChange({ ...block, height }))}
        {commonSpacing}
      </div>
    );
  }

  if (block.type === "html") {
    return (
      <div className="landen-email-body-editor__inspector-section">
        <div className="landen-email-body-editor__html-source">
          <div className="landen-email-body-editor__html-source-header">
            <div>
              <strong>HTML source</strong>
              <small>This is the only editable HTML surface.</small>
            </div>
            <span>Source</span>
          </div>
          <AtomicTokenInput
            value={block.html}
            definitions={definitions}
            disabled={disabled}
            multiline
            ariaLabel="Raw HTML editor"
            placeholder="<p>Your HTML</p>"
            className="landen-email-body-editor__atomic-input landen-email-body-editor__html-source-input"
            onChange={(html) => onChange({ ...block, html })}
          />
        </div>
        {commonSpacing}
      </div>
    );
  }

  return null;
};
