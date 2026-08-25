import * as React from "react";
import { EmailSpacing } from "../../core/ast/types";

export interface SpacingControlsProps {
  value: EmailSpacing;
  disabled?: boolean;
  onChange: (value: EmailSpacing) => void;
}

export const SpacingControls: React.FC<SpacingControlsProps> = ({
  value,
  disabled,
  onChange,
}) => {
  const handleChange = (side: keyof EmailSpacing, rawValue: string): void => {
    const parsed = Number.parseFloat(rawValue);
    const safe = Number.isFinite(parsed) ? Math.max(0, Math.min(240, parsed)) : 0;
    onChange({ ...value, [side]: safe });
  };

  return (
    <fieldset className="landen-email-body-editor__spacing">
      <legend>Padding ({value.top}px {value.right}px {value.bottom}px {value.left}px)</legend>
      <label>
        <span>Top</span>
        <input
          type="number"
          min={0}
          max={240}
          value={value.top}
          disabled={disabled}
          aria-label="Top padding"
          onChange={(e) => handleChange("top", e.target.value)}
        />
      </label>
      <label>
        <span>Right</span>
        <input
          type="number"
          min={0}
          max={240}
          value={value.right}
          disabled={disabled}
          aria-label="Right padding"
          onChange={(e) => handleChange("right", e.target.value)}
        />
      </label>
      <label>
        <span>Bottom</span>
        <input
          type="number"
          min={0}
          max={240}
          value={value.bottom}
          disabled={disabled}
          aria-label="Bottom padding"
          onChange={(e) => handleChange("bottom", e.target.value)}
        />
      </label>
      <label>
        <span>Left</span>
        <input
          type="number"
          min={0}
          max={240}
          value={value.left}
          disabled={disabled}
          aria-label="Left padding"
          onChange={(e) => handleChange("left", e.target.value)}
        />
      </label>
    </fieldset>
  );
};
