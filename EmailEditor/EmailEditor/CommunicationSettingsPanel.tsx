import * as React from "react";
import { DataverseAuthoringService, TableMetadataItem } from "./dataverseMetadata";
import { PathPicker } from "./PathPicker";
import {
  CommunicationAuthoringState,
  DynamicContentDefinition,
  RecipientConfiguration,
  RecipientDefinition,
  RecordPath,
  SingleRecordConfiguration,
  TableReference,
  TriggerConfiguration,
  TriggerMessage,
} from "./types";

export interface CommunicationSettingsPanelProps {
  service: DataverseAuthoringService;
  state: CommunicationAuthoringState;
  disabled: boolean;
  onChange: (state: CommunicationAuthoringState) => void;
}

type PickerTarget = "regarding" | "sender" | "to" | "cc" | "bcc" | undefined;

function newRecipient(path: RecordPath): RecipientDefinition {
  return {
    id: `recipient-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    displayName: path.displayPath,
    path,
  };
}

function summarizeRecord(configuration: SingleRecordConfiguration): string {
  return configuration.record?.path.displayPath || "Not configured";
}

function summarizeRecipients(configuration: RecipientConfiguration): string {
  if (configuration.recipients.length === 0) {
    return "None";
  }
  return configuration.recipients.map((item) => item.displayName).join(", ");
}

function tokenValue(definition: DynamicContentDefinition): string {
  return `{{${definition.key}}}`;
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
      .then((items) => { if (!cancelled) setTables(items); })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load tables."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [service]);

  const needle = search.trim().toLowerCase();
  const visible = tables.filter((table) => !needle
    || table.displayName.toLowerCase().includes(needle)
    || table.logicalName.toLowerCase().includes(needle));

  return (
    <div className="landen-email-dialog-backdrop landen-path-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-path-picker" role="dialog" aria-modal="true" aria-label="Choose trigger table">
        <div className="landen-email-dialog__header">
          <h2>Choose trigger table</h2>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>
        <div className="landen-path-picker__search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={search} placeholder="Search tables" autoFocus onChange={(event) => setSearch(event.target.value)} />
        </div>
        {loading && <div className="landen-path-picker__loading">Loading Dataverse tables…</div>}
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
                  <small>{table.logicalName}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const UpdateFieldPicker: React.FC<{
  service: DataverseAuthoringService;
  root: TableReference;
  selected: string[];
  onCancel: () => void;
  onSave: (attributes: string[]) => void;
}> = ({ service, root, selected, onCancel, onSave }) => {
  const [table, setTable] = React.useState<TableMetadataItem>();
  const [values, setValues] = React.useState<Set<string>>(new Set(selected));
  const [search, setSearch] = React.useState("");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    service.getTable(root.logicalName)
      .then((item) => { if (!cancelled) setTable(item); })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load fields."); });
    return () => { cancelled = true; };
  }, [root.logicalName, service]);

  const needle = search.trim().toLowerCase();
  const attributes = (table?.attributes || [])
    .filter((attribute) => attribute.logicalName !== root.primaryIdAttribute)
    .filter((attribute) => !needle
      || attribute.displayName.toLowerCase().includes(needle)
      || attribute.logicalName.toLowerCase().includes(needle));

  const toggle = (logicalName: string): void => {
    setValues((current) => {
      const next = new Set(current);
      if (next.has(logicalName)) next.delete(logicalName); else next.add(logicalName);
      return next;
    });
  };

  return (
    <div className="landen-email-dialog-backdrop landen-path-picker-backdrop" role="presentation">
      <section className="landen-email-dialog landen-path-picker" role="dialog" aria-modal="true" aria-label="Choose update fields">
        <div className="landen-email-dialog__header">
          <div>
            <h2>Choose update fields</h2>
            <small>Send only when at least one selected field is included in the update. Leave empty to send on every update.</small>
          </div>
          <button type="button" aria-label="Close" onClick={onCancel}>×</button>
        </div>
        <div className="landen-path-picker__search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={search} placeholder="Search fields" autoFocus onChange={(event) => setSearch(event.target.value)} />
        </div>
        {error && <p className="landen-email-dialog__error">{error}</p>}
        <div className="landen-path-picker__body">
          {attributes.map((attribute) => (
            <label className="landen-field-checkbox" key={attribute.logicalName}>
              <input type="checkbox" checked={values.has(attribute.logicalName)} onChange={() => toggle(attribute.logicalName)} />
              <span><strong>{attribute.displayName}</strong><small>{attribute.logicalName}</small></span>
            </label>
          ))}
        </div>
        <div className="landen-email-dialog__footer">
          <button className="landen-email-primary-button" type="button" onClick={() => onSave(Array.from(values).sort())}>Use fields</button>
          <button type="button" onClick={onCancel}>Cancel</button>
        </div>
      </section>
    </div>
  );
};

export const CommunicationSettingsPanel: React.FC<CommunicationSettingsPanelProps> = ({
  service,
  state,
  disabled,
  onChange,
}) => {
  const [showTablePicker, setShowTablePicker] = React.useState(false);
  const [showUpdateFields, setShowUpdateFields] = React.useState(false);
  const [pickerTarget, setPickerTarget] = React.useState<PickerTarget>();
  const subjectRef = React.useRef<HTMLInputElement>(null);
  const preheaderRef = React.useRef<HTMLInputElement>(null);

  const setTrigger = (changes: Partial<TriggerConfiguration>): void => {
    onChange({ ...state, trigger: { ...state.trigger, ...changes } });
  };

  const chooseRoot = (root: TableReference): void => {
    const changedRoot = state.trigger.root?.logicalName !== root.logicalName;
    onChange({
      ...state,
      trigger: {
        ...state.trigger,
        root,
        enabled: state.trigger.message !== "Manual" && state.trigger.enabled,
        updateAttributes: changedRoot ? [] : state.trigger.updateAttributes,
      },
      ...(changedRoot ? {
        dynamicContent: [],
        regarding: { schemaVersion: 1 },
        sender: { schemaVersion: 1 },
        to: { schemaVersion: 1, recipients: [] },
        cc: { schemaVersion: 1, recipients: [] },
        bcc: { schemaVersion: 1, recipients: [] },
      } : {}),
    });
    setShowTablePicker(false);
  };

  const setMessage = (message: TriggerMessage): void => {
    setTrigger({
      message,
      enabled: message === "Manual" ? false : state.trigger.enabled,
      updateAttributes: message === "Update" ? state.trigger.updateAttributes : [],
    });
  };

  const applyRecord = (path: RecordPath): void => {
    const recipient = newRecipient(path);
    if (pickerTarget === "regarding") {
      onChange({ ...state, regarding: { schemaVersion: 1, record: recipient } });
    } else if (pickerTarget === "sender") {
      onChange({ ...state, sender: { schemaVersion: 1, record: recipient } });
    } else if (pickerTarget) {
      const target = state[pickerTarget] as RecipientConfiguration;
      onChange({ ...state, [pickerTarget]: { ...target, recipients: [...target.recipients, recipient] } });
    }
    setPickerTarget(undefined);
  };

  const removeRecipient = (field: "to" | "cc" | "bcc", id: string): void => {
    const target = state[field];
    onChange({ ...state, [field]: { ...target, recipients: target.recipients.filter((item) => item.id !== id) } });
  };

  const insertToken = (definition: DynamicContentDefinition, target: "subject" | "preheader"): void => {
    const input = target === "subject" ? subjectRef.current : preheaderRef.current;
    const currentValue = target === "subject" ? state.subject : state.preheaderText;
    const token = tokenValue(definition);
    const start = input?.selectionStart ?? currentValue.length;
    const end = input?.selectionEnd ?? start;
    const next = `${currentValue.slice(0, start)}${token}${currentValue.slice(end)}`;
    onChange({ ...state, [target === "subject" ? "subject" : "preheaderText"]: next });
    window.setTimeout(() => {
      input?.focus();
      input?.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const root = state.trigger.root;

  return (
    <section className="landen-communication-settings" aria-label="Communication settings">
      <div className="landen-settings-section">
        <div className="landen-settings-section__heading">
          <div><strong>Trigger</strong><small>Choose what Dataverse event sends this communication.</small></div>
          <label className="landen-switch"><input type="checkbox" disabled={disabled || !root || state.trigger.message === "Manual"} checked={state.trigger.enabled} onChange={(event) => setTrigger({ enabled: event.target.checked })} /><span>Enabled</span></label>
        </div>
        <button type="button" className="landen-setting-value" disabled={disabled} onClick={() => setShowTablePicker(true)}>
          <span><small>Trigger table</small><strong>{root?.displayName || "Choose a Dataverse table"}</strong>{root && <em>{root.logicalName}</em>}</span><span>›</span>
        </button>
        <label className="landen-setting-control">
          <span>Event</span>
          <select value={state.trigger.message} disabled={disabled || !root} onChange={(event) => setMessage(event.target.value as TriggerMessage)}>
            <option value="Manual">On demand only</option>
            <option value="Create">When a row is created</option>
            <option value="Update">When a row is updated</option>
          </select>
        </label>
        {root && state.trigger.message === "Update" && (
          <button type="button" className="landen-setting-value" disabled={disabled} onClick={() => setShowUpdateFields(true)}>
            <span><small>Update fields</small><strong>{state.trigger.updateAttributes.length ? `${state.trigger.updateAttributes.length} selected` : "Any field (every update)"}</strong></span><span>›</span>
          </button>
        )}
      </div>

      <div className="landen-settings-section">
        <div className="landen-settings-section__heading"><div><strong>Email headers</strong><small>Subject and inbox preview text can use the same dynamic tokens as the body.</small></div></div>
        <label className="landen-setting-control">
          <span>Subject</span>
          <input ref={subjectRef} type="text" value={state.subject} disabled={disabled} onChange={(event) => onChange({ ...state, subject: event.target.value })} />
        </label>
        {state.dynamicContent.length > 0 && (
          <div className="landen-inline-tokens">
            {state.dynamicContent.map((definition) => <button type="button" key={`subject-${definition.id}`} disabled={disabled} onClick={() => insertToken(definition, "subject")}>+ {definition.displayName}</button>)}
          </div>
        )}
        <label className="landen-setting-control">
          <span>Preheader</span>
          <input ref={preheaderRef} type="text" value={state.preheaderText} disabled={disabled} onChange={(event) => onChange({ ...state, preheaderText: event.target.value })} />
        </label>
      </div>

      <div className="landen-settings-section">
        <div className="landen-settings-section__heading"><div><strong>Delivery</strong><small>Choose send behavior and records relative to the trigger, just like dynamic text.</small></div></div>
        <label className="landen-setting-control">
          <span>Send behavior</span>
          <select value={state.sendMode} disabled={disabled} onChange={(event) => onChange({ ...state, sendMode: Number(event.target.value) })}>
            <option value={100000001}>Send immediately</option>
            <option value={100000000}>Create draft</option>
          </select>
        </label>
        <label className="landen-setting-control">
          <span>Importance</span>
          <select value={state.importance} disabled={disabled} onChange={(event) => onChange({ ...state, importance: Number(event.target.value) })}>
            <option value={100000000}>Low</option>
            <option value={100000001}>Normal</option>
            <option value={100000002}>High</option>
          </select>
        </label>
        <label className="landen-switch landen-switch--inline">
          <input type="checkbox" checked={state.allowParentOverride} disabled={disabled} onChange={(event) => onChange({ ...state, allowParentOverride: event.target.checked })} />
          <span>Allow parent/on-demand overrides</span>
        </label>
        <button type="button" className="landen-setting-value" disabled={disabled || !root} onClick={() => setPickerTarget("regarding")}>
          <span><small>Regarding</small><strong>{summarizeRecord(state.regarding)}</strong></span><span>›</span>
        </button>
        <button type="button" className="landen-setting-value" disabled={disabled || !root} onClick={() => setPickerTarget("sender")}>
          <span><small>From (optional)</small><strong>{summarizeRecord(state.sender)}</strong></span><span>›</span>
        </button>
        {(["to", "cc", "bcc"] as const).map((field) => (
          <div className="landen-recipient-setting" key={field}>
            <div className="landen-recipient-setting__top">
              <span><small>{field.toUpperCase()}</small><strong>{summarizeRecipients(state[field])}</strong></span>
              <button type="button" disabled={disabled || !root} onClick={() => setPickerTarget(field)}>Add</button>
            </div>
            {state[field].recipients.length > 0 && (
              <div className="landen-recipient-chips">
                {state[field].recipients.map((recipient) => (
                  <span key={recipient.id}>{recipient.displayName}<button type="button" aria-label={`Remove ${recipient.displayName}`} disabled={disabled} onClick={() => removeRecipient(field, recipient.id)}>×</button></span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {showTablePicker && <TablePicker service={service} selected={root} onCancel={() => setShowTablePicker(false)} onSelect={chooseRoot} />}
      {showUpdateFields && root && <UpdateFieldPicker service={service} root={root} selected={state.trigger.updateAttributes} onCancel={() => setShowUpdateFields(false)} onSave={(attributes) => { setTrigger({ updateAttributes: attributes }); setShowUpdateFields(false); }} />}
      {pickerTarget && root && (
        <PathPicker
          service={service}
          root={root}
          mode={pickerTarget === "regarding" ? "record" : "recipient"}
          title={pickerTarget === "regarding" ? "Choose Regarding" : pickerTarget === "sender" ? "Choose sender" : `Add ${pickerTarget.toUpperCase()} recipient`}
          onCancel={() => setPickerTarget(undefined)}
          onSelectRecord={applyRecord}
        />
      )}
    </section>
  );
};
