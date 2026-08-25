import * as React from "react";
import { EmailDesignSettings } from "../../core/ast/types";

export interface DocumentSettingsProps {
  settings: EmailDesignSettings;
  disabled?: boolean;
  onChange: (settings: EmailDesignSettings) => void;
}

export const DocumentSettings: React.FC<DocumentSettingsProps> = ({
  settings,
  disabled,
  onChange,
}) => {
  return (
    <details className="landen-email-body-editor__inspector-group" open>
      <summary>Email settings</summary>
      <div className="landen-email-body-editor__inspector-section">
        <label className="landen-email-body-editor__field">
          <span>Content width</span>
          <span className="landen-email-body-editor__number-input">
            <input
              type="number"
              min={320}
              max={1200}
              value={settings.contentWidth}
              disabled={disabled}
              aria-label="Email content width in pixels"
              onChange={(e) => onChange({
                ...settings,
                contentWidth: Number.parseInt(e.target.value, 10) || 600,
              })}
            />
            <em>px</em>
          </span>
        </label>

        <label className="landen-email-body-editor__field">
          <span>Outer background</span>
          <span className="landen-email-body-editor__color-input">
            <input
              type="color"
              value={settings.backgroundColor}
              disabled={disabled}
              aria-label="Outer canvas background color"
              onChange={(e) => onChange({
                ...settings,
                backgroundColor: e.target.value,
              })}
            />
            <input
              type="text"
              value={settings.backgroundColor}
              disabled={disabled}
              aria-label="Outer canvas background color hex"
              onChange={(e) => onChange({
                ...settings,
                backgroundColor: e.target.value,
              })}
            />
          </span>
        </label>

        <label className="landen-email-body-editor__field">
          <span>Body background</span>
          <span className="landen-email-body-editor__color-input">
            <input
              type="color"
              value={settings.contentBackgroundColor}
              disabled={disabled}
              aria-label="Inner email body background color"
              onChange={(e) => onChange({
                ...settings,
                contentBackgroundColor: e.target.value,
              })}
            />
            <input
              type="text"
              value={settings.contentBackgroundColor}
              disabled={disabled}
              aria-label="Inner email body background color hex"
              onChange={(e) => onChange({
                ...settings,
                contentBackgroundColor: e.target.value,
              })}
            />
          </span>
        </label>

        <label className="landen-email-body-editor__field">
          <span>Default font</span>
          <select
            value={settings.fontFamily}
            disabled={disabled}
            aria-label="Default font family"
            onChange={(e) => onChange({
              ...settings,
              fontFamily: e.target.value,
            })}
          >
            <option value="Arial, Helvetica, sans-serif">Arial / Helvetica</option>
            <option value="'Segoe UI', Tahoma, Geneva, Verdana, sans-serif">Segoe UI</option>
            <option value="'Times New Roman', Times, serif">Times New Roman</option>
            <option value="Georgia, serif">Georgia</option>
            <option value="'Courier New', Courier, monospace">Courier New</option>
          </select>
        </label>

        <label className="landen-email-body-editor__field">
          <span>Default text color</span>
          <span className="landen-email-body-editor__color-input">
            <input
              type="color"
              value={settings.textColor}
              disabled={disabled}
              aria-label="Default text color"
              onChange={(e) => onChange({
                ...settings,
                textColor: e.target.value,
              })}
            />
            <input
              type="text"
              value={settings.textColor}
              disabled={disabled}
              aria-label="Default text color hex"
              onChange={(e) => onChange({
                ...settings,
                textColor: e.target.value,
              })}
            />
          </span>
        </label>
      </div>
    </details>
  );
};
