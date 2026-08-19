import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { DataverseAuthoringService } from "./dataverseMetadata";
import { EmailDesigner, EmailDesignerProps } from "./EmailDesigner";

export class DynamicEmailEditor implements ComponentFramework.ReactControl<IInputs, IOutputs> {
  private notifyOutputChanged!: () => void;
  private currentValue = "";
  private lastFrameworkValue = "";
  private initialized = false;
  private service!: DataverseAuthoringService;

  public init(
    context: ComponentFramework.Context<IInputs>,
    notifyOutputChanged: () => void,
    _state: ComponentFramework.Dictionary,
  ): void {
    this.notifyOutputChanged = notifyOutputChanged;
    this.service = new DataverseAuthoringService(context.webAPI, {
      currentRecordId: context.parameters.entityId?.raw || undefined,
      currentEntityName: context.parameters.entityName?.raw || undefined,
      currentUserId: context.userSettings?.userId || undefined,
    });
    context.mode.trackContainerResize(true);
  }

  public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
    const incomingValue = context.parameters.emailHtml.raw || "";

    this.service.setRuntimeContext({
      currentRecordId: context.parameters.entityId?.raw || undefined,
      currentEntityName: context.parameters.entityName?.raw || undefined,
      currentUserId: context.userSettings?.userId || undefined,
    });

    const platformTheme = (context as any).fluentDesignLanguage?.tokenTheme || {};
    const themeStyle = {
      "--landen-accent": platformTheme.colorBrandBackground || "#0f6cbd",
      "--landen-accent-strong":
        platformTheme.colorBrandBackgroundPressed
        || platformTheme.colorBrandBackgroundHover
        || "#115ea3",
      "--landen-accent-soft":
        platformTheme.colorBrandBackground2
        || platformTheme.colorNeutralBackground2
        || "#eff6fc",
      "--landen-border": platformTheme.colorNeutralStroke1 || "#d1d1d1",
      "--landen-text": platformTheme.colorNeutralForeground1 || "#242424",
      "--landen-muted": platformTheme.colorNeutralForeground2 || "#616161",
      "--landen-soft": platformTheme.colorNeutralBackground2 || "#f5f5f5",
      "--landen-surface": platformTheme.colorNeutralBackground1 || "#ffffff",
      "--landen-shadow": platformTheme.colorNeutralShadowAmbient || "rgba(0, 0, 0, 0.08)",
    } as React.CSSProperties;

    if (!this.initialized) {
      this.currentValue = incomingValue;
      this.lastFrameworkValue = incomingValue;
      this.initialized = true;
    } else if (incomingValue !== this.lastFrameworkValue) {
      this.currentValue = incomingValue;
      this.lastFrameworkValue = incomingValue;
    }

    const props: EmailDesignerProps = {
      value: this.currentValue,
      dynamicContentConfig: context.parameters.dynamicContentConfig.raw || undefined,
      unlayerProjectId: context.parameters.unlayerProjectId.raw || undefined,
      disabled: context.mode.isControlDisabled,
      allocatedHeight: context.mode.allocatedHeight,
      service: this.service,
      onChange: this.handleChange,
      themeStyle,
    };

    return React.createElement(EmailDesigner, props);
  }

  public getOutputs(): IOutputs {
    return { emailHtml: this.currentValue };
  }

  public destroy(): void {
    // React and the in-process Tiptap editors release resources when the virtual control unmounts.
  }

  private readonly handleChange = (value: string): void => {
    if (value === this.currentValue) return;
    this.currentValue = value;
    this.notifyOutputChanged();
  };
}
