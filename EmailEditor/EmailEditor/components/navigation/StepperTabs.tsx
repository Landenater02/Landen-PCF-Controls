import * as React from "react";

export interface StepperTabsProps {
  activePane: "loading" | "trigger" | "design";
  showTestSend: boolean;
  settingsLoaded: boolean;
  triggerConfigured: boolean;
  composeReady: boolean;
  testReady: boolean;
  triggerSaving: boolean;
  recordReady: boolean;
  disabled?: boolean;
  onSelectTrigger: () => void;
  onSelectDesign: () => void;
  onOpenTestSend: () => void;
}

export const StepperTabs: React.FC<StepperTabsProps> = ({
  activePane,
  showTestSend,
  settingsLoaded,
  triggerConfigured,
  composeReady,
  testReady,
  triggerSaving,
  recordReady,
  disabled,
  onSelectTrigger,
  onSelectDesign,
  onOpenTestSend,
}) => {
  return (
    <div className="landen-email-tabs" role="tablist" aria-label="Email setup progress">
      <button
        type="button"
        role="tab"
        aria-selected={activePane === "trigger"}
        className={activePane === "trigger" ? "active" : ""}
        onClick={onSelectTrigger}
      >
        <span className="landen-email-tab-check" aria-hidden="true">
          {triggerConfigured ? "OK" : "1"}
        </span>
        <span>
          <strong>Start</strong>
          <small>Choose trigger</small>
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activePane === "design"}
        className={activePane === "design" ? "active" : ""}
        disabled={!settingsLoaded || !triggerConfigured || triggerSaving || !recordReady}
        onClick={onSelectDesign}
      >
        <span className="landen-email-tab-check" aria-hidden="true">
          {composeReady ? "OK" : "2"}
        </span>
        <span>
          <strong>Compose</strong>
          <small>Write &amp; personalize</small>
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={showTestSend}
        className={showTestSend ? "active" : ""}
        disabled={disabled || !settingsLoaded || !triggerConfigured || !testReady || !recordReady}
        onClick={onOpenTestSend}
      >
        <span className="landen-email-tab-check" aria-hidden="true">
          {testReady ? "OK" : "3"}
        </span>
        <span>
          <strong>Test</strong>
          <small>{testReady ? "Send a safe preview" : "Add a subject first"}</small>
        </span>
      </button>
    </div>
  );
};
