import * as React from "react";
import { DataverseAuthoringService } from "./dataverseMetadata";
import {
  CommunicationAuthoringState,
  TableReference,
  TriggerConfiguration,
  TriggerMessage,
} from "./types";

export interface TriggerSetupPanelProps {
  service: DataverseAuthoringService;
  state: CommunicationAuthoringState;
  disabled: boolean;
  busy: boolean;
  recordReady: boolean;
  onChange: (state: CommunicationAuthoringState) => void;
  onContinue: () => void;
}

const TablePicker: React.FC<{
  service: DataverseAuthoringService;
  selected?: TableReference;
  onCancel: () => void;
  onSelect: (table: TableReference) => void;
}> = ({ service, selected, onCancel, onSelect }) => {
  const [tables, setTables] = React.useState<TableReference[]>([]);
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    service.listTables()
      .then((items) => {
        if (!cancelled) setTables(items);
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Could not load available record types.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [service]);

  const needle = search.trim().toLowerCase();
  const visible = tables.filter((table) => !needle
    || table.displayName.toLowerCase().includes(needle)
    || table.logicalName.toLowerCase().includes(needle));

  return (
    <div className="landen-email-dialog-backdrop landen-path-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-path-picker" role="dialog" aria-modal="true" aria-label="Choose what starts the email">
        <div className="landen-email-dialog__header landen-path-picker__header">
          <div>
            <h2>Choose what starts the email</h2>
            <div className="landen-path-picker__crumbs">Pick the type of record this email should respond to.</div>
          </div>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>
        <div className="landen-path-picker__search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            placeholder="Search record types"
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {loading && <div className="landen-path-picker__loading">Loading record types…</div>}
        {error && <p className="landen-email-dialog__error">{error}</p>}
        {!loading && (
          <div className="landen-path-picker__body">
            {visible.map((table) => (
              <button
                className={`landen-path-picker__row${selected?.logicalName === table.logicalName ? " landen-path-picker__row--selected" : ""}`}
                type="button"
                key={table.logicalName}
                onClick={() => onSelect(table)}
              >
                <span className="landen-path-picker__relationship-icon">▦</span>
                <span className="landen-path-picker__row-text">
                  <strong>{table.displayName}</strong>
                  <small>Record type</small>
                </span>
                <span className="landen-path-picker__chevron">›</span>
              </button>
            ))}
            {visible.length === 0 && (
              <div className="landen-trigger-empty">No record types match your search.</div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

function isAutomaticMessage(message: TriggerMessage): boolean {
  return message === "Create" || message === "Update";
}

export const TriggerSetupPanel: React.FC<TriggerSetupPanelProps> = ({
  service,
  state,
  disabled,
  busy,
  recordReady,
  onChange,
  onContinue,
}) => {
  const [showTablePicker, setShowTablePicker] = React.useState(false);
  const [pendingRoot, setPendingRoot] = React.useState<TableReference>();
  const root = state.trigger.root;
  const configured = Boolean(root && isAutomaticMessage(state.trigger.message));

  const setTrigger = (changes: Partial<TriggerConfiguration>): void => {
    onChange({
      ...state,
      trigger: {
        ...state.trigger,
        ...changes,
      },
    });
  };

  const applyRoot = (nextRoot: TableReference): void => {
    const changedRoot = state.trigger.root?.logicalName !== nextRoot.logicalName;
    onChange({
      ...state,
      trigger: {
        ...state.trigger,
        root: nextRoot,
        // Trigger selection configures a draft. Live delivery is activated
        // explicitly from the final Review/Test step.
        enabled: false,
        updateAttributes: [],
      },
      ...(changedRoot ? {
        dynamicContent: [],
        regarding: { schemaVersion: 1 },
        sender: { schemaVersion: 1 },
        to: { schemaVersion: 1, recipients: [], template: "" },
        cc: { schemaVersion: 1, recipients: [], template: "" },
        bcc: { schemaVersion: 1, recipients: [], template: "" },
      } : {}),
    });
    setPendingRoot(undefined);
    setShowTablePicker(false);
  };

  const chooseRoot = (nextRoot: TableReference): void => {
    const changedRoot = state.trigger.root?.logicalName !== nextRoot.logicalName;
    const hasConfiguredContent = state.dynamicContent.length > 0
      || Boolean(state.to.template?.trim())
      || Boolean(state.cc.template?.trim())
      || Boolean(state.bcc.template?.trim())
      || [state.to, state.cc, state.bcc].some((item) => Array.isArray(item.recipients) && item.recipients.length > 0)
      || Boolean(state.regarding.record)
      || Boolean(state.sender.record)
      || Boolean(state.subject.trim());
    if (changedRoot && state.trigger.root && hasConfiguredContent) {
      setPendingRoot(nextRoot);
      setShowTablePicker(false);
      return;
    }
    applyRoot(nextRoot);
  };

  const chooseMessage = (message: "Create" | "Update"): void => {
    setTrigger({
      message,
      // Changing the event always returns the communication to Draft so the
      // complete recipient and content configuration can be reviewed first.
      enabled: false,
      // Feature 1 intentionally treats every update as eligible. Field-level
      // trigger filtering can be reintroduced later without changing the saved contract.
      updateAttributes: [],
    });
  };

  return (
    <section className="landen-trigger-setup" aria-label="Trigger setup">
      <div className="landen-trigger-setup__intro">
        <span className="landen-step-eyebrow">1 · START CONDITION</span>
        <h2>When should this email send?</h2>
        <p>Choose the kind of record this email listens to, then choose the event that starts it. You can change this later.</p>
      </div>

      {!recordReady && (
        <div className="landen-trigger-save-first" role="status">
          <span aria-hidden="true">1</span>
          <div>
            <strong>Save the email once before setup</strong>
            <p>Give the record a name above, then use <strong>Save</strong> in the app command bar. The designer will unlock automatically after the record exists.</p>
          </div>
        </div>
      )}

      <div className="landen-trigger-card">
        <button
          type="button"
          className="landen-trigger-table"
          disabled={disabled || busy}
          onClick={() => setShowTablePicker(true)}
        >
          <span>
            <small>Record type</small>
            <strong>{root?.displayName || "Choose a record type"}</strong>
            {root && <em>Click to change</em>}
          </span>
          <span className="landen-trigger-table__chevron">›</span>
        </button>

        <fieldset className="landen-trigger-event" disabled={disabled || busy || !root}>
          <legend>When should it run?</legend>
          <label className={`landen-trigger-event-option${state.trigger.message === "Create" ? " selected" : ""}`}>
            <input
              type="radio"
              name="landen-trigger-message"
              value="Create"
              checked={state.trigger.message === "Create"}
              onChange={() => chooseMessage("Create")}
            />
            <span>
              <strong>When a record is created</strong>
              <small>Send when a new {root?.displayName || "record"} is added.</small>
            </span>
          </label>
          <label className={`landen-trigger-event-option${state.trigger.message === "Update" ? " selected" : ""}`}>
            <input
              type="radio"
              name="landen-trigger-message"
              value="Update"
              checked={state.trigger.message === "Update"}
              onChange={() => chooseMessage("Update")}
            />
            <span>
              <strong>When a record is updated</strong>
              <small>Send when an existing {root?.displayName || "record"} changes.</small>
            </span>
          </label>
        </fieldset>
      </div>

      <div className="landen-trigger-setup__footer">
        <span>{!recordReady ? "Save this email once to continue." : configured ? `Next: write the email for ${root?.displayName} records.` : "Choose a record type and when it should send."}</span>
        <button
          type="button"
          className="landen-email-primary-button"
          disabled={disabled || busy || !configured || !recordReady}
          onClick={onContinue}
        >
          {busy ? "Saving…" : "Continue to compose"}
        </button>
      </div>

      {pendingRoot && state.trigger.root && (
        <div className="landen-email-dialog-backdrop" role="presentation">
          <section className="landen-email-dialog landen-trigger-change-dialog" role="dialog" aria-modal="true" aria-labelledby="landen-trigger-change-title">
            <div className="landen-email-dialog__header">
              <div>
                <h2 id="landen-trigger-change-title">Change the start condition?</h2>
                <p>Personalization is tied to the current {state.trigger.root.displayName} trigger.</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setPendingRoot(undefined)}>×</button>
            </div>
            <div className="landen-trigger-change-dialog__body">
              <div className="landen-trigger-change-summary">
                <span><small>Current</small><strong>{state.trigger.root.displayName}</strong></span>
                <span aria-hidden="true">→</span>
                <span><small>New</small><strong>{pendingRoot.displayName}</strong></span>
              </div>
              <p>Changing the trigger will clear the personalized values and recipient mappings built from the current record type. The email layout is kept, but any personalized values already placed in the subject or body will need to be replaced.</p>
            </div>
            <div className="landen-email-dialog__footer">
              <button type="button" onClick={() => setPendingRoot(undefined)}>Keep current trigger</button>
              <button className="landen-email-primary-button" type="button" onClick={() => applyRoot(pendingRoot)}>Change trigger</button>
            </div>
          </section>
        </div>
      )}

      {showTablePicker && (
        <TablePicker
          service={service}
          selected={root}
          onCancel={() => setShowTablePicker(false)}
          onSelect={chooseRoot}
        />
      )}
    </section>
  );
};
