import * as React from "react";
import { validateCommunicationForActivation } from "./emailActivationValidation";
import type {
  CommunicationAuthoringState,
  DynamicContentDefinition,
  RecipientConfiguration,
} from "./types";

export type LifecycleAction = "activate" | "pause";

export interface EmailActivationDialogProps {
  action: LifecycleAction;
  state: CommunicationAuthoringState;
  design: unknown;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

type RecipientField = "to" | "cc" | "bcc";

const RECIPIENT_FIELDS: readonly { key: RecipientField; label: string }[] = [
  { key: "to", label: "Send to" },
  { key: "cc", label: "Cc" },
  { key: "bcc", label: "Bcc" },
];

const TOKEN_PATTERN = /\{\{\s*(dts_[a-z0-9_]+)\s*\}\}/gi;

function expressionItems(template: string): string[] {
  return template
    .split(/[;,\r\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function definitionsIn(
  expression: string,
  definitions: readonly DynamicContentDefinition[],
): DynamicContentDefinition[] {
  const byKey = new Map(definitions.map((definition) => [definition.key.toLowerCase(), definition]));
  const result: DynamicContentDefinition[] = [];
  const seen = new Set<string>();
  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(expression)) !== null) {
    const key = match[1].toLowerCase();
    const definition = byKey.get(key);
    if (definition && !seen.has(key)) {
      result.push(definition);
      seen.add(key);
    }
  }
  return result;
}

const RecipientGroup: React.FC<{
  label: string;
  configuration: RecipientConfiguration;
  definitions: readonly DynamicContentDefinition[];
}> = ({ label, configuration, definitions }) => {
  const expressions = expressionItems(configuration.template || "");
  const mappings = Array.isArray(configuration.recipients) ? configuration.recipients : [];
  const count = expressions.length + mappings.length;

  return (
    <section className="landen-activation-recipient-group" aria-label={`${label} recipients`}>
      <div className="landen-activation-recipient-group__heading">
        <strong>{label}</strong>
        <span>{count === 0 ? "None" : `${count} ${count === 1 ? "destination" : "destinations"}`}</span>
      </div>
      {count === 0 ? (
        <p className="landen-activation-recipient-empty">No recipients configured.</p>
      ) : (
        <div className="landen-activation-recipient-list">
          {expressions.map((expression, index) => {
            const dynamicDefinitions = definitionsIn(expression, definitions);
            const dynamic = dynamicDefinitions.length > 0;
            return (
              <div className="landen-activation-recipient" key={`expression-${index}-${expression}`}>
                <span className={`landen-activation-recipient__kind${dynamic ? " is-dynamic" : ""}`}>
                  {dynamic ? "Personalized" : "Fixed"}
                </span>
                <div>
                  <code>{expression}</code>
                  {dynamicDefinitions.map((definition) => (
                    <small key={definition.key}>
                      {definition.displayName}{definition.sourcePath ? ` · ${definition.sourcePath}` : ""}
                    </small>
                  ))}
                </div>
              </div>
            );
          })}
          {mappings.map((recipient, index) => (
            <div className="landen-activation-recipient" key={recipient.id || `legacy-${index}`}>
              <span className="landen-activation-recipient__kind is-legacy">Record mapping</span>
              <div>
                <strong>{recipient.displayName || "Legacy recipient mapping"}</strong>
                <small>{recipient.path?.displayPath || "Incomplete recipient path"} · resolved when the email sends</small>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const EmailActivationDialog: React.FC<EmailActivationDialogProps> = ({
  action,
  state,
  design,
  onCancel,
  onConfirm,
}) => {
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const validation = React.useMemo(
    () => validateCommunicationForActivation(state, design),
    [design, state],
  );
  const activating = action === "activate";
  const titleId = `landen-email-${action}-title`;

  const confirm = async (): Promise<void> => {
    if (busy || (activating && (!acknowledged || validation.issues.length > 0))) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not ${action} this email.`);
      setBusy(false);
    }
  };

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !busy) {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);

  return (
    <div className="landen-email-dialog-backdrop landen-activation-backdrop" role="presentation">
      <section
        className="landen-email-dialog landen-activation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="landen-email-dialog__header">
          <div>
            <span className={`landen-activation-state-icon${activating ? " is-activate" : ""}`} aria-hidden="true">
              {activating ? "ON" : "II"}
            </span>
            <div>
              <h2 id={titleId}>{activating ? "Review and activate" : "Pause automated delivery?"}</h2>
              <p>
                {activating
                  ? "Matching records can send this email as soon as activation succeeds. Review every destination first."
                  : "New matching records will stop creating email dispatches. Your trigger and email design stay saved."}
              </p>
            </div>
          </div>
          <button type="button" aria-label="Close" disabled={busy} onClick={onCancel}>×</button>
        </div>

        <div className="landen-activation-body">
          <section className="landen-activation-summary" aria-label="Automation summary">
            <div><small>Starts when</small><strong>{state.trigger.root?.displayName || "Record"} · {state.trigger.message === "Create" ? "created" : "updated"}</strong></div>
            <div><small>Subject</small><strong>{state.subject || "No subject"}</strong></div>
          </section>

          {activating && (
            <>
              {validation.issues.length > 0 && (
                <section className="landen-activation-blockers" role="alert">
                  <strong>Fix these items before activation</strong>
                  <ul>{validation.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
                </section>
              )}

              <div className="landen-activation-recipients">
                <div className="landen-activation-recipients__intro">
                  <strong>Recipient review</strong>
                  <span>Fixed addresses, personalized values, and record mappings are all shown below.</span>
                </div>
                {RECIPIENT_FIELDS.map(({ key, label }) => (
                  <RecipientGroup
                    key={key}
                    label={label}
                    configuration={state[key]}
                    definitions={state.dynamicContent}
                  />
                ))}
              </div>

              <label className={`landen-activation-acknowledgement${validation.issues.length > 0 ? " is-disabled" : ""}`}>
                <input
                  type="checkbox"
                  checked={acknowledged}
                  disabled={busy || validation.issues.length > 0}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                />
                <span>
                  <strong>I reviewed every Send to, Cc, and Bcc destination.</strong>
                  <small>I understand that matching records can send this email automatically after activation.</small>
                </span>
              </label>
            </>
          )}

          {error && <div className="landen-email-dialog__error" role="alert">{error}</div>}
        </div>

        <div className="landen-email-dialog__footer">
          <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
          <button
            className={activating ? "landen-email-primary-button landen-activate-button" : "landen-email-danger-button"}
            type="button"
            disabled={busy || (activating && (!acknowledged || validation.issues.length > 0))}
            onClick={() => { void confirm(); }}
          >
            {busy ? (activating ? "Activating…" : "Pausing…") : (activating ? "Activate email" : "Pause email")}
          </button>
        </div>
      </section>
    </div>
  );
};
