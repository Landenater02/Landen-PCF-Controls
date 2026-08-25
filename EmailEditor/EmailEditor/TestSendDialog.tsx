import * as React from "react";
import { DataverseAuthoringService } from "./dataverseMetadata";
import { TableReference, TestSendProgress, TestSendRow } from "./types";

export interface TestSendDialogProps {
  trigger: TableReference;
  service: DataverseAuthoringService;
  disabled: boolean;
  onPrepareSend: () => Promise<void>;
  onCancel: () => void;
  onOpenPreview?: () => void;
}

type DialogPhase = "ready" | "preparing" | "queued" | "sent" | "failed";

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function statusText(progress: TestSendProgress | undefined): string {
  if (!progress) return "";
  switch (progress.status) {
    case "pending": return "Preparing the test…";
    case "queued": return "Test queued for delivery…";
    case "processing": return "Sending test email…";
    case "sent": return "Test email sent.";
    case "failed": return progress.error || "The test email could not be sent.";
    default: return "";
  }
}

export const TestSendDialog: React.FC<TestSendDialogProps> = ({
  trigger,
  service,
  disabled,
  onPrepareSend,
  onCancel,
  onOpenPreview,
}) => {
  const [search, setSearch] = React.useState("");
  const [rows, setRows] = React.useState<TestSendRow[]>([]);
  const [selectedId, setSelectedId] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [loadingRows, setLoadingRows] = React.useState(true);
  const [rowError, setRowError] = React.useState("");
  const [phase, setPhase] = React.useState<DialogPhase>("ready");
  const [progress, setProgress] = React.useState<TestSendProgress>();
  const [error, setError] = React.useState("");
  const [emailTouched, setEmailTouched] = React.useState(false);
  const cancelledRef = React.useRef(false);

  React.useEffect(() => () => { cancelledRef.current = true; }, []);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && (phase === "ready" || phase === "sent" || phase === "failed")) {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, onCancel]);

  React.useEffect(() => {
    let active = true;
    void service.getCurrentUserEmail().then((address) => {
      if (!active || !address) return;
      setEmail((current) => current.trim() ? current : address);
    });
    return () => { active = false; };
  }, [service]);

  React.useEffect(() => {
    let active = true;
    setLoadingRows(true);
    setRowError("");
    const timer = setTimeout(() => {
      void service.searchTriggerRows(trigger, search)
        .then((items) => {
          if (!active) return;
          setRows(items);
          setSelectedId((current) => current && items.some((item) => item.id === current) ? current : "");
        })
        .catch((reason) => {
          if (!active) return;
          setRows([]);
          setRowError(reason instanceof Error ? reason.message : "Could not load records.");
        })
        .finally(() => { if (active) setLoadingRows(false); });
    }, search ? 250 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, service, trigger]);

  const canSend = Boolean(selectedId && isValidEmail(email) && (phase === "ready" || phase === "failed") && !disabled);

  const pollUntilComplete = async (initial: TestSendProgress): Promise<void> => {
    let current = initial;
    setProgress(current);
    for (let attempt = 0; attempt < 35; attempt += 1) {
      if (cancelledRef.current) return;
      if (current.status === "pending" && attempt >= 5) {
        setPhase("failed");
        setError("The test send could not be queued. Please try again or ask an administrator to check the test-send service.");
        return;
      }
      if (current.status === "sent") {
        setPhase("sent");
        return;
      }
      if (current.status === "failed") {
        setPhase("failed");
        setError(current.error || "The test email could not be sent.");
        return;
      }

      setPhase("queued");
      await new Promise<void>((resolve) => setTimeout(resolve, 1200));
      if (cancelledRef.current) return;
      current = await service.getTestSendProgress(current.requestId);
      setProgress(current);
    }

    // The queue continues after the modal stops polling. This is not a failure;
    // Dataverse/Outlook flow execution can occasionally take longer than the UI wait.
    setPhase("queued");
  };

  const send = (): void => {
    setEmailTouched(true);
    if (!selectedId || !isValidEmail(email) || disabled || (phase !== "ready" && phase !== "failed")) return;

    setError("");
    setPhase("preparing");
    void (async () => {
      try {
        // Export and persist the current Unlayer design first so the test always
        // uses exactly what the author is looking at, including unsaved edits.
        await onPrepareSend();
        if (cancelledRef.current) return;
        const queued = await service.queueTestSend(trigger, selectedId, email.trim());
        if (cancelledRef.current) return;
        await pollUntilComplete(queued);
      } catch (reason) {
        if (cancelledRef.current) return;
        setError(reason instanceof Error ? reason.message : "The test email could not be queued.");
        setPhase("failed");
      }
    })();
  };

  const busy = phase === "preparing" || phase === "queued";
  const selectedRow = rows.find((item) => item.id === selectedId);

  return (
    <div className="landen-email-dialog-backdrop landen-test-send-backdrop" role="presentation">
      <section className="landen-email-dialog landen-test-send-dialog" role="dialog" aria-modal="true" aria-labelledby="landen-test-send-title">
        <header className="landen-email-dialog__header">
          <div>
            <h2 id="landen-test-send-title">Test your email</h2>
            <p>Choose sample data, then send a safe preview to yourself or another test address.</p>
          </div>
          <button type="button" aria-label="Close test send" disabled={phase === "preparing"} onClick={onCancel}>×</button>
        </header>

        {phase === "sent" ? (
          <div className="landen-test-send-result landen-test-send-result--success">
            <span className="landen-test-send-result__icon" aria-hidden="true">✓</span>
            <h3>Test sent successfully</h3>
            <p>The email was sent to <strong>{email.trim()}</strong>{selectedRow ? ` using ${selectedRow.displayName}.` : "."}</p>
            {progress?.renderedSubject && <small>Subject: {progress.renderedSubject}</small>}
          </div>
        ) : (
          <div className="landen-test-send-body">
            <div className="landen-test-send-safety">
              <span aria-hidden="true">✓</span>
              <div><strong>Safe test mode</strong><small>No customer or live recipient will receive this test.</small></div>
            </div>
            <div className="landen-test-send-section">
              <div className="landen-test-send-section__heading">
                <span className="landen-test-send-step">1</span>
                <div><strong>Choose sample data</strong><small>Select a {trigger.displayName} record to preview dynamic values and related data.</small></div>
              </div>
              <label className="landen-test-send-search">
                <span>Search {trigger.displayName} records</span>
                <input
                  type="search"
                  value={search}
                  disabled={busy}
                  placeholder={`Search ${trigger.displayName}`}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="landen-test-send-records" aria-live="polite">
                {loadingRows && <div className="landen-test-send-empty">Loading records…</div>}
                {!loadingRows && rowError && <div className="landen-email-dialog__error">{rowError}</div>}
                {!loadingRows && !rowError && rows.length === 0 && <div className="landen-test-send-empty">No matching records found.</div>}
                {!loadingRows && !rowError && rows.map((row) => (
                  <label key={row.id} className={`landen-test-send-record${selectedId === row.id ? " selected" : ""}`}>
                    <input
                      type="radio"
                      name="landen-test-send-record"
                      checked={selectedId === row.id}
                      disabled={busy}
                      onChange={() => setSelectedId(row.id)}
                    />
                    <span>{row.displayName}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="landen-test-send-section">
              <div className="landen-test-send-section__heading">
                <span className="landen-test-send-step">2</span>
                <div><strong>Choose the test recipient</strong><small>Only this address receives the test. Live To, Cc, and Bcc recipients are never used.</small></div>
              </div>
              <label className="landen-test-send-email">
                <span>Send test to</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  disabled={busy}
                  placeholder="you@company.com"
                  onBlur={() => setEmailTouched(true)}
                  onChange={(event) => setEmail(event.target.value)}
                />
                {emailTouched && email && !isValidEmail(email) && <small className="landen-test-send-field-error">Enter a valid email address.</small>}
              </label>
            </div>

            {(phase === "preparing" || phase === "queued") && (
              <div className="landen-test-send-progress" role="status">
                <span className="landen-test-send-spinner" aria-hidden="true" />
                <div><strong>{phase === "preparing" ? "Preparing your test" : statusText(progress)}</strong><small>{phase === "preparing" ? "Saving the latest design before it is queued." : "You can keep this window open while delivery completes."}</small></div>
              </div>
            )}

            {phase === "failed" && <div className="landen-email-dialog__error" role="alert">{error || statusText(progress)}</div>}
          </div>
        )}

        <footer className="landen-email-dialog__footer">
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" disabled={phase === "preparing"} onClick={onCancel}>{phase === "sent" ? "Close" : "Cancel"}</button>
            {phase !== "sent" && onOpenPreview && (
              <button
                type="button"
                className="landen-email-secondary-button"
                disabled={busy}
                onClick={() => {
                  onCancel();
                  onOpenPreview();
                }}
              >
                Preview design
              </button>
            )}
          </div>
          {phase !== "sent" && (
            <button className="landen-email-primary-button" type="button" disabled={!canSend || busy} onClick={send}>
              {busy ? "Sending test…" : phase === "failed" ? "Try again" : "Send test email"}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
};
