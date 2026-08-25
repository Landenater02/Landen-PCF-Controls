import * as React from "react";
import { SaveStatus } from "../../types";

export interface TopToolbarProps {
  status: SaveStatus;
  isTriggerEnabled: boolean;
  disabled?: boolean;
  activePane: "loading" | "trigger" | "design";
  recordReady: boolean;
  settingsLoaded: boolean;
  triggerConfigured: boolean;
  testReady: boolean;
  onRetrySave?: () => void;
  onOpenPreview?: () => void;
  onOpenTestSend?: () => void;
  onLifecycleAction?: (action: "activate" | "pause") => void;
  children?: React.ReactNode;
}

function statusLabel(status: SaveStatus): string {
  switch (status) {
    case "dirty": return "Changes pending";
    case "saving": return "Saving changes...";
    case "saved": return "All changes saved";
    case "error": return "Couldn't save";
    default: return "Ready";
  }
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  status,
  isTriggerEnabled,
  disabled,
  activePane,
  recordReady,
  settingsLoaded,
  triggerConfigured,
  testReady,
  onRetrySave,
  onOpenPreview,
  onOpenTestSend,
  onLifecycleAction,
  children,
}) => {
  return (
    <div className="landen-email-toolbar">
      <div className="landen-email-toolbar__identity">
        <div>
          <strong>Automated email designer</strong>
          <span className="landen-email-toolbar__status-line">
            <span className={`landen-email-lifecycle${isTriggerEnabled ? " is-active" : ""}`}>
              {isTriggerEnabled ? "Active" : "Draft"}
            </span>
            <span className={`landen-email-status landen-email-status--${status}`}>
              {statusLabel(status)}
            </span>
          </span>
        </div>
      </div>

      {children}

      <div className="landen-email-toolbar__actions">
        {activePane === "design" && status === "error" && (
          <button
            className="landen-email-secondary-button"
            type="button"
            disabled={disabled || !recordReady}
            onClick={onRetrySave}
          >
            Retry save
          </button>
        )}
        {activePane === "design" && (
          <>
            <button
              className="landen-email-secondary-button landen-preview-button"
              type="button"
              disabled={disabled || !recordReady}
              onClick={onOpenPreview}
              title="Preview email in desktop & mobile viewports"
            >
              Preview
            </button>
            <button
              className="landen-email-secondary-button landen-test-send-button"
              type="button"
              disabled={disabled || !settingsLoaded || !triggerConfigured || !testReady || !recordReady}
              onClick={onOpenTestSend}
            >
              Send test
            </button>
            <button
              className={isTriggerEnabled ? "landen-email-secondary-button" : "landen-email-primary-button"}
              type="button"
              disabled={disabled || !settingsLoaded || !triggerConfigured || !recordReady}
              onClick={() => onLifecycleAction?.(isTriggerEnabled ? "pause" : "activate")}
            >
              {isTriggerEnabled ? "Pause delivery" : "Review & activate"}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
