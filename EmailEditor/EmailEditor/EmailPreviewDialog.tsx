import * as React from "react";
import { LandenEmailDesign, renderEmailHtml } from "./emailBodyModel";
import { injectPreheader } from "./emailDocument";
import type { CommunicationAuthoringState, DynamicContentDefinition } from "./types";

export interface EmailPreviewDialogProps {
  state: CommunicationAuthoringState;
  design: LandenEmailDesign;
  definitions: DynamicContentDefinition[];
  disabled?: boolean;
  onClose: () => void;
  onOpenTestSend?: () => void;
}

type ViewportMode = "desktop" | "mobile";

function generateSampleValue(key: string, label?: string, path?: string): string {
  const normalized = `${key} ${label || ""} ${path || ""}`.toLowerCase();
  if (normalized.includes("first") || normalized.includes("fname") || normalized.includes("given")) return "Alex";
  if (normalized.includes("last") || normalized.includes("lname") || normalized.includes("surname")) return "Morgan";
  if (normalized.includes("full") || normalized.includes("contact") || normalized.includes("name")) return "Alex Morgan";
  if (normalized.includes("email") || normalized.includes("mail")) return "alex.morgan@contoso.com";
  if (normalized.includes("phone") || normalized.includes("mobile") || normalized.includes("tel")) return "+1 (555) 234-5678";
  if (normalized.includes("account") || normalized.includes("company") || normalized.includes("org")) return "Contoso Ltd.";
  if (normalized.includes("number") || normalized.includes("id") || normalized.includes("ticket") || normalized.includes("case")) return "CAS-48201-X";
  if (normalized.includes("amount") || normalized.includes("price") || normalized.includes("total") || normalized.includes("cost") || normalized.includes("revenue")) return "$1,250.00";
  if (normalized.includes("date") || normalized.includes("due") || normalized.includes("created") || normalized.includes("time")) return "August 24, 2026";
  if (normalized.includes("address") || normalized.includes("street")) return "100 Innovation Way, Suite 400";
  if (normalized.includes("city")) return "Seattle";
  if (normalized.includes("state")) return "WA";
  if (normalized.includes("zip") || normalized.includes("postal")) return "98101";
  if (normalized.includes("title") || normalized.includes("job") || normalized.includes("role")) return "Senior Operations Lead";
  return label ? `[${label}]` : `[${key.replace(/^dts_/i, "")}]`;
}

function resolveSampleHtml(
  rawHtml: string,
  definitions: readonly DynamicContentDefinition[],
  useSampleData: boolean,
): string {
  if (!useSampleData) return rawHtml;

  const defMap = new Map<string, DynamicContentDefinition>();
  definitions.forEach((def) => defMap.set(def.key.toLowerCase(), def));

  return rawHtml.replace(/\{\{\s*(dts_[a-z0-9_]+)\s*\}\}/gi, (match, keyName: string) => {
    const key = keyName.toLowerCase();
    const def = defMap.get(key);
    return generateSampleValue(key, def?.displayName, def?.sourcePath);
  });
}

function resolveSampleText(
  text: string,
  definitions: readonly DynamicContentDefinition[],
  useSampleData: boolean,
): string {
  if (!useSampleData || !text) return text;
  const defMap = new Map<string, DynamicContentDefinition>();
  definitions.forEach((def) => defMap.set(def.key.toLowerCase(), def));

  return text.replace(/\{\{\s*(dts_[a-z0-9_]+)\s*\}\}/gi, (match, keyName: string) => {
    const key = keyName.toLowerCase();
    const def = defMap.get(key);
    return generateSampleValue(key, def?.displayName, def?.sourcePath);
  });
}

export const EmailPreviewDialog: React.FC<EmailPreviewDialogProps> = ({
  state,
  design,
  definitions,
  disabled = false,
  onClose,
  onOpenTestSend,
}) => {
  const [viewport, setViewport] = React.useState<ViewportMode>("desktop");
  const [sampleData, setSampleData] = React.useState(true);
  const bodyRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  React.useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [viewport]);

  const compiledHtml = React.useMemo(() => {
    const baseHtml = renderEmailHtml(design);
    const withPreheader = injectPreheader(baseHtml, state.preheaderText);
    return resolveSampleHtml(withPreheader, definitions, sampleData);
  }, [design, state.preheaderText, definitions, sampleData]);

  const resolvedSubject = React.useMemo(
    () => resolveSampleText(state.subject || "(No subject)", definitions, sampleData),
    [state.subject, definitions, sampleData],
  );

  const resolvedPreheader = React.useMemo(
    () => resolveSampleText(state.preheaderText || "", definitions, sampleData),
    [state.preheaderText, definitions, sampleData],
  );

  const toRecipientsSummary = React.useMemo(() => {
    const to = state.to?.template?.trim();
    if (to) return resolveSampleText(to, definitions, sampleData);
    if (state.to?.recipients && state.to.recipients.length > 0) {
      return state.to.recipients.map((r) => r.displayName).join(", ");
    }
    return "recipient@example.com";
  }, [state.to, definitions, sampleData]);

  return (
    <div className="landen-email-dialog-backdrop landen-preview-backdrop" role="presentation">
      <section
        className={`landen-email-dialog landen-preview-dialog is-view-${viewport}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="landen-email-preview-title"
      >
        <header className="landen-email-dialog__header landen-preview-dialog__header">
          <div className="landen-preview-dialog__title-group">
            <h2 id="landen-email-preview-title">Email preview</h2>
            <p>Review how your email looks in desktop and mobile inboxes before sending test emails.</p>
          </div>

          <div className="landen-preview-dialog__controls">
            {/* Viewport switcher */}
            <div className="landen-preview-dialog__toggle-group" role="group" aria-label="Device viewport">
              <button
                type="button"
                className={`landen-preview-dialog__toggle-btn${viewport === "desktop" ? " is-active" : ""}`}
                title="Desktop view (600px)"
                aria-pressed={viewport === "desktop"}
                onClick={() => setViewport("desktop")}
              >
                <span>🖥️ Desktop</span>
              </button>
              <button
                type="button"
                className={`landen-preview-dialog__toggle-btn${viewport === "mobile" ? " is-active" : ""}`}
                title="Mobile view (375px)"
                aria-pressed={viewport === "mobile"}
                onClick={() => setViewport("mobile")}
              >
                <span>📱 Mobile</span>
              </button>
            </div>

            {/* Sample data toggle */}
            <label className="landen-preview-dialog__sample-toggle" title="Toggle between sample values and {{dts_*}} tags">
              <input
                type="checkbox"
                checked={sampleData}
                onChange={(e) => setSampleData(e.target.checked)}
              />
              <span>Sample data</span>
            </label>

            <button
              type="button"
              className="landen-preview-dialog__close-btn"
              aria-label="Close preview dialog"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </header>

        <div ref={bodyRef} className={`landen-preview-dialog__body is-${viewport}`}>
          {/* Desktop Mode View */}
          {viewport === "desktop" && (
            <>
              <div className="landen-preview-envelope">
                <div className="landen-preview-envelope__row">
                  <span className="landen-preview-envelope__label">Subject:</span>
                  <strong className="landen-preview-envelope__value">{resolvedSubject}</strong>
                </div>
                {resolvedPreheader && (
                  <div className="landen-preview-envelope__row">
                    <span className="landen-preview-envelope__label">Preheader:</span>
                    <span className="landen-preview-envelope__value landen-preview-envelope__preheader">
                      {resolvedPreheader}
                    </span>
                  </div>
                )}
                <div className="landen-preview-envelope__row landen-preview-envelope__row--meta">
                  <div>
                    <span className="landen-preview-envelope__label">From:</span>
                    <span>Automated Email Sender &lt;noreply@company.com&gt;</span>
                  </div>
                  <div>
                    <span className="landen-preview-envelope__label">To:</span>
                    <span>{toRecipientsSummary}</span>
                  </div>
                </div>
              </div>

              <div className="landen-preview-stage is-desktop">
                <div className="landen-preview-device landen-preview-device--desktop">
                  <div className="landen-preview-device__screen">
                    <iframe
                      className="landen-preview-iframe"
                      title="Desktop Email rendered preview"
                      srcDoc={compiledHtml}
                      sandbox="allow-same-origin"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Mobile Mode View with Realistic Smartphone Mockup */}
          {viewport === "mobile" && (
            <div className="landen-preview-stage is-mobile">
              <div className="landen-preview-phone-case">
                {/* Phone side buttons */}
                <span className="landen-preview-phone__side-btn is-volume-up" aria-hidden="true" />
                <span className="landen-preview-phone__side-btn is-volume-down" aria-hidden="true" />
                <span className="landen-preview-phone__side-btn is-power" aria-hidden="true" />

                <div className="landen-preview-phone-screen">
                  {/* Top Status Bar */}
                  <div className="landen-mobile-status-bar">
                    <span className="landen-mobile-status-bar__time">9:41</span>
                    <div className="landen-mobile-dynamic-island" aria-hidden="true">
                      <span className="landen-mobile-dynamic-island__sensor" />
                      <span className="landen-mobile-dynamic-island__camera" />
                    </div>
                    <div className="landen-mobile-status-bar__icons" aria-hidden="true">
                      <span className="landen-mobile-icon">5G</span>
                      <span className="landen-mobile-icon">📶</span>
                      <span className="landen-mobile-icon">🔋</span>
                    </div>
                  </div>

                  {/* In-App Mobile Mail Header */}
                  <div className="landen-mobile-mail-header">
                    <div className="landen-mobile-mail-nav">
                      <span className="landen-mobile-mail-back">‹ Inboxes</span>
                      <div className="landen-mobile-mail-actions" aria-hidden="true">
                        <span>📥</span>
                        <span>🗑️</span>
                        <span>↩️</span>
                      </div>
                    </div>

                    <div className="landen-mobile-mail-meta">
                      <h3 className="landen-mobile-mail-subject">{resolvedSubject}</h3>
                      <div className="landen-mobile-mail-sender-row">
                        <div className="landen-mobile-mail-avatar" aria-hidden="true">
                          <span>✉️</span>
                        </div>
                        <div className="landen-mobile-mail-sender-info">
                          <div className="landen-mobile-mail-sender-top">
                            <strong>Automated Email</strong>
                            <small>Just now</small>
                          </div>
                          <div className="landen-mobile-mail-to-pill">
                            <span>To: {toRecipientsSummary}</span>
                          </div>
                        </div>
                      </div>
                      {resolvedPreheader && (
                        <div className="landen-mobile-mail-preheader-snippet">
                          {resolvedPreheader}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sandboxed Mobile Email Content */}
                  <div className="landen-mobile-mail-content">
                    <iframe
                      className="landen-preview-iframe landen-preview-iframe--mobile"
                      title="Mobile Email rendered preview"
                      srcDoc={compiledHtml}
                      sandbox="allow-same-origin"
                    />
                  </div>

                  {/* Bottom iOS Home Indicator */}
                  <div className="landen-mobile-home-bar" aria-hidden="true">
                    <span className="landen-mobile-home-pill" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="landen-email-dialog__footer landen-preview-dialog__footer">
          <div className="landen-preview-dialog__footer-left">
            <small>
              {viewport === "desktop" ? "Standard 600px desktop client view" : "Responsive 375px mobile client view"}
              {sampleData ? " · Sample tokens resolved" : " · Raw flow tokens displayed"}
            </small>
          </div>
          <div className="landen-preview-dialog__footer-actions">
            <button type="button" onClick={onClose}>
              Close
            </button>
            {onOpenTestSend && (
              <button
                type="button"
                className="landen-email-primary-button"
                disabled={disabled}
                onClick={() => {
                  onClose();
                  onOpenTestSend();
                }}
              >
                Send test email →
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
};
