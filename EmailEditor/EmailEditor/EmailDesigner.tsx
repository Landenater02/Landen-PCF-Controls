import * as React from "react";
import { DataverseAuthoringService } from "./dataverseMetadata";
import { DynamicContentPanel } from "./DynamicContentPanel";
import { EmailBodyEditor, EmailBodyEditorHandle } from "./EmailBodyEditor";
import { EmailHeaderFields } from "./EmailHeaderFields";
import { TriggerSetupPanel } from "./TriggerSetupPanel";
import { TestSendDialog } from "./TestSendDialog";
import { EmailPreviewDialog } from "./EmailPreviewDialog";
import { EmailActivationDialog, LifecycleAction } from "./EmailActivationDialog";
import {
  importEmailDesign,
  LandenEmailDesign,
  normalizeLandenEmailDesign,
  renderEmailHtml,
} from "./emailBodyModel";
import {
  injectPreheader,
  parseDynamicContentConfig,
  parseEmailDocument,
  serializeEmailDocument,
} from "./emailDocument";
import {
  CommunicationAuthoringState,
  DynamicContentDefinition,
  SaveStatus,
  TriggerConfiguration,
} from "./types";

export interface EmailDesignerProps {
  value: string;
  dynamicContentConfig?: string;
  /** Retained as a manifest-compatible no-op while existing forms migrate from Unlayer. */
  unlayerProjectId?: number;
  disabled: boolean;
  allocatedHeight: number;
  service: DataverseAuthoringService;
  onChange: (value: string) => void;
  themeStyle?: React.CSSProperties;
}

type ActivePane = "loading" | "trigger" | "design";

const EMPTY_AUTHORING_STATE: CommunicationAuthoringState = {
  subject: "",
  preheaderText: "",
  sendMode: 100000000,
  importance: 100000001,
  allowParentOverride: true,
  dynamicContent: [],
  trigger: { schemaVersion: 1, enabled: false, message: "Manual", updateAttributes: [] },
  regarding: { schemaVersion: 1 },
  sender: { schemaVersion: 1 },
  to: { schemaVersion: 1, recipients: [], template: "" },
  cc: { schemaVersion: 1, recipients: [], template: "" },
  bcc: { schemaVersion: 1, recipients: [], template: "" },
};

function statusLabel(status: SaveStatus): string {
  switch (status) {
    case "dirty": return "Changes pending";
    case "saving": return "Saving changes...";
    case "saved": return "All changes saved";
    case "error": return "Couldn't save";
    default: return "Ready";
  }
}

function mergeDefinitions(
  primary: DynamicContentDefinition[],
  fallback: DynamicContentDefinition[],
): DynamicContentDefinition[] {
  const map = new Map<string, DynamicContentDefinition>();
  fallback.forEach((item) => map.set(item.key, item));
  primary.forEach((item) => map.set(item.key, item));
  return Array.from(map.values());
}

function isTriggerConfigured(trigger: TriggerConfiguration): boolean {
  const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  return Boolean(
    trigger.root
    && (trigger.message === "Create" || trigger.message === "Update"),
  ) || isLocalhost;
}

interface SaveSnapshot {
  revision: number;
  state: CommunicationAuthoringState;
  design: LandenEmailDesign;
  documentValue: string;
  activateRuntime: boolean;
}

function documentFor(
  state: CommunicationAuthoringState,
  design: LandenEmailDesign,
): string {
  const html = injectPreheader(renderEmailHtml(design), state.preheaderText);
  return serializeEmailDocument(html, design, state.dynamicContent);
}

function asDraft(state: CommunicationAuthoringState): CommunicationAuthoringState {
  return state.trigger.enabled
    ? { ...state, trigger: { ...state.trigger, enabled: false } }
    : state;
}

export const EmailDesigner: React.FC<EmailDesignerProps> = ({
  value,
  dynamicContentConfig,
  disabled,
  allocatedHeight,
  service,
  onChange,
  themeStyle,
}) => {
  const configuredDefinitions = React.useMemo(
    () => parseDynamicContentConfig(dynamicContentConfig),
    [dynamicContentConfig],
  );
  const initialDocument = React.useMemo(
    () => parseEmailDocument(value, configuredDefinitions),
    // External framework values are synchronized by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const initialDesign = React.useMemo(
    () => importEmailDesign(
      initialDocument.design,
      initialDocument.html,
      initialDocument.dynamicContent,
    ),
    // The initial document is immutable; later values are loaded explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const bodyEditorRef = React.useRef<EmailBodyEditorHandle>(null);
  const stateRef = React.useRef<CommunicationAuthoringState>({
    ...EMPTY_AUTHORING_STATE,
    dynamicContent: initialDocument.dynamicContent,
  });
  const designRef = React.useRef<LandenEmailDesign>(initialDesign);
  const onChangeRef = React.useRef(onChange);
  const lastEmittedValueRef = React.useRef(value);
  const lastLoadedValueRef = React.useRef(value);
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout>>();
  const pendingSaveRef = React.useRef<SaveSnapshot>();
  const saveQueueRef = React.useRef<Promise<void>>(Promise.resolve());
  const saveRevisionRef = React.useRef(0);
  const mountedRef = React.useRef(true);
  const initialPaneChosenRef = React.useRef(false);
  const starterDocument = React.useMemo(() => {
    if (value.trim()) return "";
    return serializeEmailDocument(
      renderEmailHtml(initialDesign),
      initialDesign,
      initialDocument.dynamicContent,
    );
    // The starter value belongs to the first framework value only. Later
    // framework updates are synchronized by the value effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [authoring, setAuthoring] = React.useState<CommunicationAuthoringState>(stateRef.current);
  const [bodyDesign, setBodyDesign] = React.useState<LandenEmailDesign>(initialDesign);
  const [status, setStatus] = React.useState<SaveStatus>("ready");
  const [warning, setWarning] = React.useState(initialDocument.warning || "");
  const [settingsLoaded, setSettingsLoaded] = React.useState(false);
  const [activePane, setActivePane] = React.useState<ActivePane>("loading");
  const [designUnlocked, setDesignUnlocked] = React.useState(false);
  const [triggerSaving, setTriggerSaving] = React.useState(false);
  const [showPreview, setShowPreview] = React.useState(false);
  const [showTestSend, setShowTestSend] = React.useState(false);
  const [lifecycleAction, setLifecycleAction] = React.useState<LifecycleAction>();
  const [recordReady, setRecordReady] = React.useState(Boolean(service.getCurrentRecord()));

  stateRef.current = authoring;
  designRef.current = bodyDesign;
  onChangeRef.current = onChange;

  React.useEffect(() => {
    if (!starterDocument || lastEmittedValueRef.current) return;
    lastEmittedValueRef.current = starterDocument;
    onChangeRef.current(starterDocument);
  }, [starterDocument]);

  React.useEffect(() => {
    if (recordReady) return undefined;
    const timer = setInterval(() => {
      if (service.getCurrentRecord()) setRecordReady(true);
    }, 1000);
    return () => clearInterval(timer);
  }, [recordReady, service]);

  React.useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const loaded = await service.loadCommunication();
        if (cancelled) return;
        const definitions = mergeDefinitions(loaded.dynamicContent, initialDocument.dynamicContent);
        const next = { ...loaded, dynamicContent: definitions };
        const configured = isTriggerConfigured(next.trigger);
        setAuthoring(next);
        stateRef.current = next;

        const normalizedDesign = normalizeLandenEmailDesign(designRef.current, definitions);
        designRef.current = normalizedDesign;
        setBodyDesign(normalizedDesign);
        setDesignUnlocked(configured);

        if (!initialPaneChosenRef.current) {
          initialPaneChosenRef.current = true;
          setActivePane(configured ? "design" : "trigger");
        }
      } catch (reason) {
        if (!cancelled) {
          setWarning(reason instanceof Error ? reason.message : "Could not load communication settings.");
          if (!initialPaneChosenRef.current) {
            initialPaneChosenRef.current = true;
            setActivePane("trigger");
          }
        }
      } finally {
        if (!cancelled) setSettingsLoaded(true);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [initialDocument.dynamicContent, service]);

  const publishBoundDocument = React.useCallback((documentValue: string): void => {
    lastEmittedValueRef.current = documentValue;
    lastLoadedValueRef.current = documentValue;
    onChangeRef.current(documentValue);
  }, []);

  const createSnapshot = React.useCallback((
    state: CommunicationAuthoringState,
    design: LandenEmailDesign,
    activateRuntime: boolean,
  ): SaveSnapshot => ({
    revision: saveRevisionRef.current += 1,
    state,
    design,
    documentValue: documentFor(state, design),
    activateRuntime,
  }), []);

  const persistSnapshot = React.useCallback((snapshot: SaveSnapshot): Promise<void> => {
    const run = async (): Promise<void> => {
      if (mountedRef.current && snapshot.revision === saveRevisionRef.current) setStatus("saving");
      try {
        await service.saveCommunication(snapshot.state, snapshot.documentValue, snapshot.activateRuntime);
        if (mountedRef.current && snapshot.revision === saveRevisionRef.current) {
          setWarning("");
          setStatus("saved");
        }
      } catch (reason) {
        const error = reason instanceof Error ? reason : new Error("Save failed.");
        if (mountedRef.current && snapshot.revision === saveRevisionRef.current) {
          setWarning(error.message);
          setStatus("error");
        }
        throw error;
      }
    };

    // All Web API writes share one queue. A slow earlier request can no longer
    // finish after and overwrite a newer authoring snapshot.
    const result = saveQueueRef.current.then(run, run);
    saveQueueRef.current = result.catch(() => undefined);
    return result;
  }, [service]);

  const stageDocumentSave = React.useCallback((
    state: CommunicationAuthoringState,
    design: LandenEmailDesign,
    options: { immediate?: boolean; activateRuntime?: boolean } = {},
  ): Promise<void> => {
    const snapshot = createSnapshot(state, design, options.activateRuntime === true);
    // Keep the bound PCF output current immediately. The Web API write remains
    // debounced, but a form save/navigation can never miss the latest document.
    publishBoundDocument(snapshot.documentValue);
    setStatus("dirty");

    if (saveTimerRef.current !== undefined) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = undefined;
    }
    pendingSaveRef.current = undefined;

    if (options.immediate) return persistSnapshot(snapshot);

    pendingSaveRef.current = snapshot;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = undefined;
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = undefined;
      if (pending) void persistSnapshot(pending).catch(() => undefined);
    }, 900);
    return Promise.resolve();
  }, [createSnapshot, persistSnapshot, publishBoundDocument]);

  const saveCurrentDocument = React.useCallback(async (): Promise<void> => {
    if (disabled || !isTriggerConfigured(stateRef.current.trigger)) {
      throw new Error("The email designer is not ready yet.");
    }
    await stageDocumentSave(stateRef.current, designRef.current, {
      immediate: true,
      // Test preparation preserves an already explicit Active choice. It can
      // never activate a Draft because Draft has enabled=false.
      activateRuntime: stateRef.current.trigger.enabled,
    });
  }, [disabled, stageDocumentSave]);

  const exportDocument = React.useCallback((): void => {
    void saveCurrentDocument().catch(() => undefined);
  }, [saveCurrentDocument]);

  React.useEffect(() => {
    if (value === lastLoadedValueRef.current || value === lastEmittedValueRef.current) return;
    const parsed = parseEmailDocument(value, configuredDefinitions);
    const definitions = mergeDefinitions(stateRef.current.dynamicContent, parsed.dynamicContent);
    const nextAuthoring = { ...stateRef.current, dynamicContent: definitions };
    const nextDesign = importEmailDesign(parsed.design, parsed.html, definitions);

    lastLoadedValueRef.current = value;
    stateRef.current = nextAuthoring;
    designRef.current = nextDesign;
    setAuthoring(nextAuthoring);
    setBodyDesign(nextDesign);
    setWarning(parsed.warning || "");
    setStatus("ready");
  }, [configuredDefinitions, value]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveTimerRef.current !== undefined) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = undefined;
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = undefined;
      // Best-effort Web API flush for fields that are not bound PCF outputs.
      // The document itself was already synchronously emitted above.
      if (pending) void persistSnapshot(pending).catch(() => undefined);
    };
  }, [persistSnapshot]);

  const changeAuthoring = (next: CommunicationAuthoringState): void => {
    const wasActive = stateRef.current.trigger.enabled;
    const draft = asDraft(next);
    setAuthoring(draft);
    stateRef.current = draft;
    // Trigger changes use the same serialized queue as compose changes. This
    // keeps an unfinished Draft recoverable if the author navigates away before
    // selecting Continue; an active communication is paused immediately.
    void stageDocumentSave(draft, designRef.current, { immediate: wasActive }).catch(() => undefined);
  };

  const changeComposeAuthoring = (next: CommunicationAuthoringState): void => {
    const wasActive = stateRef.current.trigger.enabled;
    const draft = asDraft(next);
    setAuthoring(draft);
    stateRef.current = draft;
    void stageDocumentSave(draft, designRef.current, { immediate: wasActive }).catch(() => undefined);
  };

  const handleDefinitionsChange = (items: DynamicContentDefinition[]): void => {
    const wasActive = stateRef.current.trigger.enabled;
    const nextAuthoring = asDraft({ ...stateRef.current, dynamicContent: items });
    stateRef.current = nextAuthoring;
    setAuthoring(nextAuthoring);
    const normalizedDesign = normalizeLandenEmailDesign(designRef.current, items);
    designRef.current = normalizedDesign;
    setBodyDesign(normalizedDesign);
    void stageDocumentSave(nextAuthoring, normalizedDesign, { immediate: wasActive }).catch(() => undefined);
  };

  const handleBodyDesignChange = React.useCallback((next: LandenEmailDesign): void => {
    const wasActive = stateRef.current.trigger.enabled;
    const nextAuthoring = asDraft(stateRef.current);
    if (nextAuthoring !== stateRef.current) {
      stateRef.current = nextAuthoring;
      setAuthoring(nextAuthoring);
    }
    designRef.current = next;
    setBodyDesign(next);
    setWarning("");
    void stageDocumentSave(nextAuthoring, next, { immediate: wasActive }).catch(() => undefined);
  }, [stageDocumentSave]);

  const insertDynamicValueIntoBody = React.useCallback((definition: DynamicContentDefinition): void => {
    if (!bodyEditorRef.current?.insertDynamic(definition)) {
      setWarning(definition.kind === "image"
        ? "Select an Image block, or drop this value onto an empty email column."
        : "Select a text, heading, button, Raw HTML, link, or image-property field first.");
      return;
    }
    setWarning("");
  }, []);

  const continueFromTrigger = React.useCallback((): void => {
    if (disabled || triggerSaving || !isTriggerConfigured(stateRef.current.trigger)) return;
    const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (!service.getCurrentRecord() && !isLocalhost) {
      setRecordReady(false);
      setWarning("Save this email once from the app command bar, then continue.");
      return;
    }

    const draft = asDraft(stateRef.current);
    stateRef.current = draft;
    setAuthoring(draft);
    setRecordReady(true);
    setTriggerSaving(true);
    setStatus("saving");
    void stageDocumentSave(draft, designRef.current, { immediate: true })
      .then(() => {
        setWarning("");
        setStatus("saved");
        setDesignUnlocked(true);
        setActivePane("design");
      })
      .catch((reason) => {
        setWarning(reason instanceof Error ? reason.message : "Could not save trigger setup.");
        setStatus("error");
      })
      .finally(() => setTriggerSaving(false));
  }, [disabled, service, stageDocumentSave, triggerSaving]);

  const showTrigger = (): void => setActivePane("trigger");
  const showDesign = (): void => {
    if (!isTriggerConfigured(stateRef.current.trigger)) return;
    if (activePane === "trigger" || !designUnlocked) {
      continueFromTrigger();
      return;
    }
    setActivePane("design");
  };

  const minimumHeight = Math.max(720, allocatedHeight > 0 ? allocatedHeight : 0);
  const triggerConfigured = isTriggerConfigured(authoring.trigger);
  const hasToRecipient = Boolean(
    authoring.to.template?.trim()
    || (Array.isArray(authoring.to.recipients) && authoring.to.recipients.length > 0),
  );
  const composeReady = Boolean(hasToRecipient && authoring.subject.trim());
  const testReady = Boolean(authoring.subject.trim());
  const triggerSummary = triggerConfigured
    ? `${authoring.trigger.root?.displayName || "Record"} / ${authoring.trigger.message === "Create" ? "when created" : "when updated"}`
    : "Start condition not configured";

  const openTestSend = (): void => {
    if (!triggerConfigured || !testReady || disabled || !recordReady) return;
    setShowTestSend(true);
  };

  const confirmLifecycleAction = React.useCallback(async (): Promise<void> => {
    if (!lifecycleAction || disabled || !recordReady) return;
    const previous = stateRef.current;
    const activate = lifecycleAction === "activate";
    const next: CommunicationAuthoringState = {
      ...previous,
      trigger: { ...previous.trigger, enabled: activate },
    };

    stateRef.current = next;
    setAuthoring(next);
    try {
      await stageDocumentSave(next, designRef.current, {
        immediate: true,
        activateRuntime: activate,
      });
      setLifecycleAction(undefined);
    } catch (reason) {
      stateRef.current = previous;
      setAuthoring(previous);
      throw reason;
    }
  }, [disabled, lifecycleAction, recordReady, stageDocumentSave]);

  return (
    <div
      className={`landen-email-editor${disabled ? " landen-email-editor--disabled" : ""}`}
      style={themeStyle}
    >
      <div className="landen-email-toolbar">
        <div className="landen-email-toolbar__identity">
          <div>
            <strong>Automated email designer</strong>
            <span className="landen-email-toolbar__status-line">
              <span className={`landen-email-lifecycle${authoring.trigger.enabled ? " is-active" : ""}`}>
                {authoring.trigger.enabled ? "Active" : "Draft"}
              </span>
              <span className={`landen-email-status landen-email-status--${status}`}>{statusLabel(status)}</span>
            </span>
          </div>
        </div>

        <div className="landen-email-tabs" role="tablist" aria-label="Email setup progress">
          <button type="button" role="tab" aria-selected={activePane === "trigger"} className={activePane === "trigger" ? "active" : ""} onClick={showTrigger}>
            <span className="landen-email-tab-check" aria-hidden="true">{triggerConfigured ? "OK" : "1"}</span>
            <span><strong>Start</strong><small>Choose trigger</small></span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePane === "design"}
            className={activePane === "design" ? "active" : ""}
            disabled={!settingsLoaded || !triggerConfigured || triggerSaving || !recordReady}
            onClick={showDesign}
          >
            <span className="landen-email-tab-check" aria-hidden="true">{composeReady ? "OK" : "2"}</span>
            <span><strong>Compose</strong><small>Write &amp; personalize</small></span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showTestSend}
            className={showTestSend ? "active" : ""}
            disabled={disabled || !settingsLoaded || !triggerConfigured || !testReady || !recordReady}
            onClick={openTestSend}
          >
            <span className="landen-email-tab-check" aria-hidden="true">{testReady ? "OK" : "3"}</span>
            <span><strong>Test</strong><small>{testReady ? "Send a safe preview" : "Add a subject first"}</small></span>
          </button>
        </div>

        <div className="landen-email-toolbar__actions">
          {activePane === "design" && status === "error" && (
            <button className="landen-email-secondary-button" type="button" disabled={disabled || !recordReady} onClick={exportDocument}>
              Retry save
            </button>
          )}
          {activePane === "design" && (
            <>
              <button
                className="landen-email-secondary-button landen-preview-button"
                type="button"
                disabled={disabled || !recordReady}
                onClick={() => setShowPreview(true)}
                title="Preview email in desktop & mobile viewports"
              >
                Preview
              </button>
              <button
                className="landen-email-secondary-button landen-test-send-button"
                type="button"
                disabled={disabled || !settingsLoaded || !triggerConfigured || !testReady || !recordReady}
                onClick={openTestSend}
              >
                Send test
              </button>
              <button
                className={authoring.trigger.enabled ? "landen-email-secondary-button" : "landen-email-primary-button"}
                type="button"
                disabled={disabled || !settingsLoaded || !triggerConfigured || !recordReady}
                onClick={() => setLifecycleAction(authoring.trigger.enabled ? "pause" : "activate")}
              >
                {authoring.trigger.enabled ? "Pause delivery" : "Review & activate"}
              </button>
            </>
          )}
        </div>
      </div>

      {warning && <div className="landen-email-warning" role="status">{warning}</div>}

      {activePane === "loading" && (
        <div className="landen-email-loading" style={{ minHeight: `${minimumHeight}px` }}>
          Loading email configuration...
        </div>
      )}

      {activePane === "trigger" && settingsLoaded && (
        <div style={{ minHeight: `${minimumHeight}px` }}>
          <TriggerSetupPanel
            service={service}
            state={authoring}
            disabled={disabled}
            busy={triggerSaving}
            recordReady={recordReady}
            onChange={changeAuthoring}
            onContinue={continueFromTrigger}
          />
        </div>
      )}

      {designUnlocked && activePane === "design" && (
        <div className="landen-email-context-bar">
          <span className="landen-email-context-bar__icon" aria-hidden="true">-&gt;</span>
          <span><small>Starts when</small><strong>{triggerSummary}</strong></span>
          <button type="button" disabled={disabled || triggerSaving} onClick={showTrigger}>Change</button>
        </div>
      )}

      {designUnlocked && (
        <div
          className={`landen-email-workspace${activePane === "design" ? "" : " landen-email-workspace--hidden"}`}
          style={{ minHeight: `${minimumHeight}px` }}
          aria-hidden={activePane !== "design"}
        >
          <div className="landen-email-compose">
            <EmailHeaderFields state={authoring} disabled={disabled} onChange={changeComposeAuthoring} />

            <div className={`landen-compose-readiness${composeReady ? " is-ready" : ""}`} role="status">
              <div>
                <span className="landen-compose-readiness__icon" aria-hidden="true">{composeReady ? "OK" : "!"}</span>
                <span>
                  <strong>{composeReady ? "The email basics are ready" : "Finish the email basics"}</strong>
                  <small>{composeReady ? "Finish the body and review every recipient before live delivery begins." : "Add a Send to value and Subject before this email can be activated."}</small>
                </span>
              </div>
              <div className="landen-compose-readiness__checks">
                <span className={hasToRecipient ? "done" : ""}>{hasToRecipient ? "OK" : "-"} Send to</span>
                <span className={authoring.subject.trim() ? "done" : ""}>{authoring.subject.trim() ? "OK" : "-"} Subject</span>
                <span className={authoring.trigger.enabled ? "done" : ""}>{authoring.trigger.enabled ? "ON" : "-"} {authoring.trigger.enabled ? "Active" : "Draft"}</span>
              </div>
            </div>

            <div className="landen-email-body-heading">
              <div>
                <span className="landen-compose-section-number">2B</span>
                <span><strong>Email body</strong><small>Build rows and content below. Personalized values are atomic editor nodes and save as flow tokens.</small></span>
              </div>
              <span>Local block editor</span>
            </div>

            <div className="landen-email-canvas">
              <EmailBodyEditor
                ref={bodyEditorRef}
                design={bodyDesign}
                definitions={authoring.dynamicContent}
                disabled={disabled}
                onChange={handleBodyDesignChange}
                sidePanel={
                  <DynamicContentPanel
                    definitions={authoring.dynamicContent}
                    root={authoring.trigger.root}
                    service={service}
                    disabled={disabled}
                    embedded
                    onChange={handleDefinitionsChange}
                    onInsertBody={insertDynamicValueIntoBody}
                  />
                }
              />
            </div>
          </div>
        </div>
      )}

      {showPreview && (
        <EmailPreviewDialog
          state={authoring}
          design={bodyDesign}
          definitions={authoring.dynamicContent}
          disabled={disabled}
          onClose={() => setShowPreview(false)}
          onOpenTestSend={() => {
            setShowPreview(false);
            openTestSend();
          }}
        />
      )}

      {showTestSend && recordReady && authoring.trigger.root && (
        <TestSendDialog
          trigger={authoring.trigger.root}
          service={service}
          disabled={disabled}
          onPrepareSend={saveCurrentDocument}
          onCancel={() => setShowTestSend(false)}
          onOpenPreview={() => setShowPreview(true)}
        />
      )}

      {lifecycleAction && (
        <EmailActivationDialog
          action={lifecycleAction}
          state={authoring}
          design={bodyDesign}
          onCancel={() => setLifecycleAction(undefined)}
          onConfirm={confirmLifecycleAction}
        />
      )}
    </div>
  );
};
