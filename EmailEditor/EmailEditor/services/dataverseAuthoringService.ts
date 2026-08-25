import {
  CommunicationAuthoringState,
  DataFieldPath,
  DynamicContentDefinition,
  NavigationSegment,
  RecipientConfiguration,
  RecordPath,
  SingleRecordConfiguration,
  TableReference,
  TestSendProgress,
  TestSendRow,
  TriggerConfiguration,
} from "../types";

export interface AttributeMetadataItem {
  logicalName: string;
  schemaName: string;
  displayName: string;
  attributeType: string;
}

export interface RelationshipMetadataItem {
  schemaName: string;
  displayName: string;
  fromEntity: string;
  toEntity: string;
  navigationProperty: string;
  lookupAttribute: string;
  collection: boolean;
}

export interface TableMetadataItem extends TableReference {
  attributes: AttributeMetadataItem[];
  relationships: RelationshipMetadataItem[];
  collections: RelationshipMetadataItem[];
}

interface LabelPayload {
  UserLocalizedLabel?: { Label?: string | null } | null;
  LocalizedLabels?: Array<{ Label?: string | null }>;
}

const EMPTY_TRIGGER: TriggerConfiguration = {
  schemaVersion: 1,
  enabled: false,
  message: "Manual",
  updateAttributes: [],
};

const EMPTY_RECIPIENTS: RecipientConfiguration = { schemaVersion: 1, recipients: [], template: "" };
const EMPTY_RECORD: SingleRecordConfiguration = { schemaVersion: 1 };

function label(value: LabelPayload | undefined, fallback: string): string {
  return value?.UserLocalizedLabel?.Label
    || value?.LocalizedLabels?.find((item) => item.Label)?.Label
    || fallback;
}

function cleanGuid(value?: string): string {
  return (value || "").replace(/[{}]/g, "");
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function normalizeDefinitions(value: unknown): DynamicContentDefinition[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is DynamicContentDefinition => Boolean(item && typeof item === "object"));
}

async function metadataGet<T>(relativeUrl: string): Promise<T> {
  const response = await fetch(`/api/data/v9.2/${relativeUrl}`, {
    method: "GET",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "OData-MaxVersion": "4.0",
      "OData-Version": "4.0",
    },
  });

  if (!response.ok) {
    throw new Error("We couldnΓÇÖt load the available record types and fields. Try again, or refresh the page if the problem continues.");
  }

  return response.json() as Promise<T>;
}

function tableRef(raw: any): TableReference {
  return {
    logicalName: raw.LogicalName,
    entitySetName: raw.EntitySetName,
    displayName: label(raw.DisplayName, raw.LogicalName),
    primaryIdAttribute: raw.PrimaryIdAttribute,
    primaryNameAttribute: raw.PrimaryNameAttribute,
    isActivityParty: raw.IsActivityParty === true,
  };
}

function pathDisplay(root: TableReference, segments: NavigationSegment[], terminalLabel?: string): string {
  const parts = [root.displayName, ...segments.map((segment) => segment.displayName)];
  if (terminalLabel) {
    parts.push(terminalLabel);
  }
  return parts.join(" > ");
}


function buildExpandQuery(segments: NavigationSegment[], terminalSelect: string): string {
  if (segments.length === 0) {
    return `?$select=${terminalSelect}`;
  }

  let nested = `${segments[segments.length - 1].navigationProperty}($select=${terminalSelect})`;
  for (let index = segments.length - 2; index >= 0; index -= 1) {
    nested = `${segments[index].navigationProperty}($expand=${nested})`;
  }
  return `?$expand=${nested}`;
}

export function buildRecordPath(root: TableReference, segments: NavigationSegment[], terminal: TableReference): RecordPath {
  const terminalId = terminal.primaryIdAttribute || `${terminal.logicalName}id`;
  return {
    root,
    segments,
    terminal,
    displayPath: pathDisplay(root, segments),
    odataQuery: buildExpandQuery(segments, terminalId),
    responsePath: [...segments.map((segment) => segment.navigationProperty), terminalId],
  };
}

export function buildFieldPath(
  root: TableReference,
  segments: NavigationSegment[],
  terminal: TableReference,
  attribute: AttributeMetadataItem,
): DataFieldPath {
  return {
    ...buildRecordPath(root, segments, terminal),
    displayPath: pathDisplay(root, segments, attribute.displayName),
    odataQuery: buildExpandQuery(segments, attribute.logicalName),
    responsePath: [...segments.map((segment) => segment.navigationProperty), attribute.logicalName],
    attributeLogicalName: attribute.logicalName,
    attributeDisplayName: attribute.displayName,
    attributeType: attribute.attributeType,
  };
}

export interface DataverseAuthoringRuntimeContext {
  currentRecordId?: string;
  currentEntityName?: string;
  currentUserId?: string;
}

export class DataverseAuthoringService {
  private readonly tableCache = new Map<string, Promise<TableMetadataItem>>();
  private tableListPromise?: Promise<TableReference[]>;
  private templateKeyPromise?: Promise<string>;
  private currentUserEmailPromise?: Promise<string>;
  private runtimeContext: DataverseAuthoringRuntimeContext;

  public constructor(
    private readonly webApi: any,
    runtimeContext: DataverseAuthoringRuntimeContext = {},
  ) {
    this.runtimeContext = { ...runtimeContext };
  }

  public setRuntimeContext(runtimeContext: DataverseAuthoringRuntimeContext): void {
    const previousUserId = cleanGuid(this.runtimeContext.currentUserId);
    this.runtimeContext = { ...this.runtimeContext, ...runtimeContext };
    if (previousUserId !== cleanGuid(this.runtimeContext.currentUserId)) {
      this.currentUserEmailPromise = undefined;
    }
  }

  public getCurrentRecord(): { id: string; entityName: string } | undefined {
    const configuredId = cleanGuid(this.runtimeContext.currentRecordId);
    const configuredEntityName = (this.runtimeContext.currentEntityName || "").trim();
    if (configuredId && configuredEntityName) {
      return { id: configuredId, entityName: configuredEntityName };
    }

    // Backward-compatible fallback for forms that have not yet bound the optional
    // entityId/entityName manifest inputs. New form configurations should bind them.
    const input = (window as any).Xrm?.Utility?.getPageContext?.().input;
    const id = cleanGuid(input?.entityId);
    const entityName = input?.entityName || "";
    if (!id || !entityName) {
      return undefined;
    }
    return { id, entityName };
  }

  public getCurrentUserEmail(): Promise<string> {
    if (!this.currentUserEmailPromise) {
      this.currentUserEmailPromise = (async () => {
        const userId = cleanGuid(this.runtimeContext.currentUserId);
        if (!userId) return "";
        try {
          const row = await this.webApi.retrieveRecord(
            "systemuser",
            userId,
            "?$select=internalemailaddress,domainname",
          );
          return String(row.internalemailaddress || row.domainname || "").trim();
        } catch {
          return "";
        }
      })();
    }
    return this.currentUserEmailPromise;
  }

  public async listTables(): Promise<TableReference[]> {
    if (!this.tableListPromise) {
      this.tableListPromise = metadataGet<any>(
        "EntityDefinitions?$select=LogicalName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,DisplayName,DisplayCollectionName,IsActivityParty,IsIntersect,IsChildEntity&$filter=IsIntersect%20eq%20false",
      ).then((payload) => (payload.value || [])
        .filter((item: any) => item.LogicalName && item.EntitySetName && item.IsChildEntity !== true)
        .map(tableRef)
        .filter((item: TableReference) => item.displayName
          && !item.logicalName.startsWith("msdyn_solution")
          && !["dts_emailcommunication", "dts_emaildispatch", "dts_emailtestsendrequest", "email", "activityparty", "asyncoperation", "plugintracelog"].includes(item.logicalName))
        .sort((left: TableReference, right: TableReference) => left.displayName.localeCompare(right.displayName)));
    }
    return this.tableListPromise;
  }

  public getTable(logicalName: string): Promise<TableMetadataItem> {
    const key = logicalName.toLowerCase();
    const cached = this.tableCache.get(key);
    if (cached) {
      return cached;
    }

    const escaped = logicalName.replace(/'/g, "''");
    const request = metadataGet<any>(
      `EntityDefinitions(LogicalName='${escaped}')?` +
      "$select=LogicalName,EntitySetName,PrimaryIdAttribute,PrimaryNameAttribute,DisplayName,IsActivityParty&" +
      "$expand=" +
      "Attributes($select=LogicalName,SchemaName,DisplayName,AttributeType,AttributeTypeName,IsValidForRead)," +
      "ManyToOneRelationships($select=SchemaName,ReferencedEntity,ReferencingEntity,ReferencingAttribute,ReferencingEntityNavigationPropertyName)," +
      "OneToManyRelationships($select=SchemaName,ReferencedEntity,ReferencingEntity,ReferencingAttribute,ReferencedEntityNavigationPropertyName)",
    ).then(async (raw): Promise<TableMetadataItem> => {
      const base = tableRef(raw);
      const allTables = await this.listTables();
      const byLogicalName = new Map(allTables.map((item) => [item.logicalName, item]));

      const attributes: AttributeMetadataItem[] = (raw.Attributes || [])
        .filter((item: any) => item.LogicalName && item.IsValidForRead !== false)
        .map((item: any) => ({
          logicalName: item.LogicalName,
          schemaName: item.SchemaName || item.LogicalName,
          displayName: label(item.DisplayName, item.LogicalName),
          attributeType: (() => {
            const displayType = String(item.AttributeTypeName?.Value || "");
            if (displayType.endsWith("Type")) return displayType.slice(0, -4);
            return displayType || String(item.AttributeType || "Unknown");
          })(),
        }))
        .filter((item: AttributeMetadataItem) => !["Virtual", "PartyList", "CalendarRules"].includes(item.attributeType))
        .sort((left: AttributeMetadataItem, right: AttributeMetadataItem) => left.displayName.localeCompare(right.displayName));

      const relationships: RelationshipMetadataItem[] = (raw.ManyToOneRelationships || [])
        .filter((item: any) => item.ReferencedEntity && item.ReferencingAttribute && item.ReferencingEntityNavigationPropertyName)
        .map((item: any) => ({
          schemaName: item.SchemaName,
          displayName: byLogicalName.get(item.ReferencedEntity)?.displayName || item.ReferencedEntity,
          fromEntity: item.ReferencingEntity || logicalName,
          toEntity: item.ReferencedEntity,
          navigationProperty: item.ReferencingEntityNavigationPropertyName,
          lookupAttribute: item.ReferencingAttribute,
          collection: false,
        }))
        .sort((left: RelationshipMetadataItem, right: RelationshipMetadataItem) => left.displayName.localeCompare(right.displayName));

      const collections: RelationshipMetadataItem[] = (raw.OneToManyRelationships || [])
        .filter((item: any) => item.ReferencingEntity && item.ReferencedEntityNavigationPropertyName)
        .map((item: any) => ({
          schemaName: item.SchemaName,
          displayName: `${byLogicalName.get(item.ReferencingEntity)?.displayName || item.ReferencingEntity} (collection)`,
          fromEntity: item.ReferencedEntity || logicalName,
          toEntity: item.ReferencingEntity,
          navigationProperty: item.ReferencedEntityNavigationPropertyName,
          lookupAttribute: item.ReferencingAttribute || "",
          collection: true,
        }))
        .sort((left: RelationshipMetadataItem, right: RelationshipMetadataItem) => left.displayName.localeCompare(right.displayName));

      return { ...base, attributes, relationships, collections };
    });

    this.tableCache.set(key, request);
    return request;
  }

  public async searchTriggerRows(
    table: TableReference,
    searchText = "",
    maximum = 25,
  ): Promise<TestSendRow[]> {
    const idAttribute = table.primaryIdAttribute || `${table.logicalName}id`;
    const nameAttribute = table.primaryNameAttribute;
    const columns = [idAttribute, nameAttribute].filter(Boolean).join(",");
    const filters: string[] = [];
    const trimmed = searchText.trim();
    if (trimmed && nameAttribute) {
      const escaped = trimmed.replace(/'/g, "''");
      filters.push(`contains(${nameAttribute},'${escaped}')`);
    }

    let options = `?$select=${columns}&$top=${Math.max(1, Math.min(maximum, 50))}`;
    if (filters.length) options += `&$filter=${filters.join(" and ")}`;
    if (nameAttribute) options += `&$orderby=${nameAttribute} asc`;

    let result: any;
    try {
      result = await this.webApi.retrieveMultipleRecords(table.logicalName, options);
    } catch {
      throw new Error(`We couldnΓÇÖt load sample ${table.displayName} records. Try again in a moment.`);
    }
    return (result.entities || []).map((row: any): TestSendRow => {
      const id = cleanGuid(String(row[idAttribute] || ""));
      const displayName = nameAttribute && row[nameAttribute]
        ? String(row[nameAttribute])
        : `${table.displayName} ${id ? id.slice(0, 8) : "record"}`;
      return { id, displayName };
    }).filter((row: TestSendRow) => Boolean(row.id));
  }

  private async ensureTemplateKey(): Promise<string> {
    if (!this.templateKeyPromise) {
      this.templateKeyPromise = (async () => {
        const current = this.getCurrentRecord();
        if (!current || current.entityName !== "dts_emailcommunication") {
          throw new Error("Save this email once from the app header before continuing.");
        }

        const row = await this.webApi.retrieveRecord(
          "dts_emailcommunication",
          current.id,
          "?$select=dts_templatekey",
        );
        const existing = String(row.dts_templatekey || "").trim();
        if (existing) return existing;

        const generated = `email_${current.id.replace(/-/g, "").toLowerCase()}`;
        await this.webApi.updateRecord("dts_emailcommunication", current.id, {
          dts_templatekey: generated,
        });
        return generated;
      })().catch((reason) => {
        this.templateKeyPromise = undefined;
        throw reason;
      });
    }
    return this.templateKeyPromise!;
  }

  public async queueTestSend(
    trigger: TableReference,
    triggerRecordId: string,
    recipientEmail: string,
  ): Promise<TestSendProgress> {
    const current = this.getCurrentRecord();
    if (!current || current.entityName !== "dts_emailcommunication") {
      throw new Error("Save this email once from the app header before sending a test.");
    }

    await this.ensureTemplateKey();
    const recipient = recipientEmail.trim();
    const created = await this.webApi.createRecord("dts_emailtestsendrequest", {
      dts_name: (`Test send ┬╖ ${trigger.displayName} ┬╖ ${new Date().toISOString()}`).slice(0, 200),
      dts_communicationid: current.id,
      dts_triggerrecordid: cleanGuid(triggerRecordId),
      dts_triggerlogicalname: trigger.logicalName,
      dts_recipientemail: recipient,
      dts_status: 100000000,
    });

    return this.getTestSendProgress(cleanGuid(created.id));
  }

  public async getTestSendProgress(requestId: string): Promise<TestSendProgress> {
    const request = await this.webApi.retrieveRecord(
      "dts_emailtestsendrequest",
      cleanGuid(requestId),
      "?$select=dts_status,dts_error,dts_dispatchid",
    );

    const requestStatus = Number(request.dts_status ?? 100000000);
    const dispatchId = cleanGuid(String(request.dts_dispatchid || ""));
    if (requestStatus === 100000003) {
      return {
        requestId: cleanGuid(requestId),
        dispatchId: dispatchId || undefined,
        status: "failed",
        error: String(request.dts_error || "The test send could not be queued."),
      };
    }

    if (!dispatchId) {
      return { requestId: cleanGuid(requestId), status: "pending" };
    }

    const dispatch = await this.webApi.retrieveRecord(
      "dts_emaildispatch",
      dispatchId,
      "?$select=dts_status,dts_error,dts_deliverymode,dts_renderedsubject",
    );
    const dispatchStatus = Number(dispatch.dts_status ?? 100000000);
    if (dispatchStatus === 100000003) {
      return {
        requestId: cleanGuid(requestId),
        dispatchId,
        status: "failed",
        error: String(dispatch.dts_error || "The test email failed during delivery."),
        deliveryMode: String(dispatch.dts_deliverymode || ""),
        renderedSubject: String(dispatch.dts_renderedsubject || ""),
      };
    }
    if (dispatchStatus === 100000002) {
      return {
        requestId: cleanGuid(requestId),
        dispatchId,
        status: "sent",
        deliveryMode: String(dispatch.dts_deliverymode || "Sent"),
        renderedSubject: String(dispatch.dts_renderedsubject || ""),
      };
    }
    if (dispatchStatus === 100000001) {
      return { requestId: cleanGuid(requestId), dispatchId, status: "processing" };
    }
    return { requestId: cleanGuid(requestId), dispatchId, status: "queued" };
  }

  public async loadCommunication(): Promise<CommunicationAuthoringState> {
    const current = this.getCurrentRecord();
    if (!current || current.entityName !== "dts_emailcommunication") {
      return {
        subject: "",
        preheaderText: "",
        sendMode: 100000000,
        importance: 100000001,
        allowParentOverride: true,
        dynamicContent: [],
        trigger: { ...EMPTY_TRIGGER },
        regarding: { ...EMPTY_RECORD },
        sender: { ...EMPTY_RECORD },
        to: { ...EMPTY_RECIPIENTS, recipients: [], template: "" },
        cc: { ...EMPTY_RECIPIENTS, recipients: [], template: "" },
        bcc: { ...EMPTY_RECIPIENTS, recipients: [], template: "" },
      };
    }

    const row = await this.webApi.retrieveRecord(
      "dts_emailcommunication",
      current.id,
      "?$select=dts_subject,dts_preheadertext,dts_sendmode,dts_importance,dts_allowparentoverride,dts_dynamiccontentconfig,dts_triggerconfiguration,dts_regardingconfiguration,dts_senderconfiguration,dts_torecipientsconfiguration,dts_ccrecipientsconfiguration,dts_bccrecipientsconfiguration,dts_triggerenabled,dts_triggerlogicalname,dts_triggerentitysetname,dts_triggermessage,dts_triggerfilterattributes",
    );

    const trigger = parseJson<TriggerConfiguration>(row.dts_triggerconfiguration, { ...EMPTY_TRIGGER });
    if (!trigger.root && row.dts_triggerlogicalname) {
      trigger.root = {
        logicalName: row.dts_triggerlogicalname,
        entitySetName: row.dts_triggerentitysetname || `${row.dts_triggerlogicalname}s`,
        displayName: row.dts_triggerlogicalname,
      };
      trigger.message = (row.dts_triggermessage || "Manual") as TriggerConfiguration["message"];
      trigger.enabled = row.dts_triggerenabled === true;
      trigger.updateAttributes = parseJson<string[]>(row.dts_triggerfilterattributes, []);
    }

    return {
      subject: row.dts_subject || "",
      preheaderText: row.dts_preheadertext || "",
      sendMode: row.dts_sendmode ?? 100000000,
      importance: row.dts_importance ?? 100000001,
      allowParentOverride: row.dts_allowparentoverride !== false,
      dynamicContent: normalizeDefinitions(parseJson<unknown>(row.dts_dynamiccontentconfig, [])),
      trigger,
      regarding: parseJson<SingleRecordConfiguration>(row.dts_regardingconfiguration, { ...EMPTY_RECORD }),
      sender: parseJson<SingleRecordConfiguration>(row.dts_senderconfiguration, { ...EMPTY_RECORD }),
      to: parseJson<RecipientConfiguration>(row.dts_torecipientsconfiguration, { ...EMPTY_RECIPIENTS, recipients: [], template: "" }),
      cc: parseJson<RecipientConfiguration>(row.dts_ccrecipientsconfiguration, { ...EMPTY_RECIPIENTS, recipients: [], template: "" }),
      bcc: parseJson<RecipientConfiguration>(row.dts_bccrecipientsconfiguration, { ...EMPTY_RECIPIENTS, recipients: [], template: "" }),
    };
  }

  private buildAuthoringPayload(
    state: CommunicationAuthoringState,
    enableRuntimeTrigger: boolean,
  ): Record<string, unknown> {
    const root = state.trigger.root;
    return {
      dts_subject: state.subject,
      dts_preheadertext: state.preheaderText || null,
      dts_sendmode: state.sendMode,
      dts_importance: state.importance,
      dts_allowparentoverride: state.allowParentOverride,
      dts_dynamiccontentconfig: JSON.stringify(state.dynamicContent),
      dts_triggerconfiguration: JSON.stringify(state.trigger),
      // Keep the authoring trigger configured in dts_triggerconfiguration, but only
      // expose it to the runtime dispatcher after the minimum live-delivery fields
      // have been saved. This prevents failed dispatch noise while a new email is
      // still between Start and Compose.
      dts_triggerenabled: Boolean(enableRuntimeTrigger && state.trigger.enabled),
      dts_triggerlogicalname: root?.logicalName || null,
      dts_triggerentitysetname: root?.entitySetName || null,
      dts_triggermessage: state.trigger.message,
      dts_triggerfilterattributes: JSON.stringify(state.trigger.updateAttributes || []),
      dts_regardingconfiguration: JSON.stringify(state.regarding),
      dts_senderconfiguration: JSON.stringify(state.sender),
      dts_torecipientsconfiguration: JSON.stringify(state.to),
      dts_ccrecipientsconfiguration: JSON.stringify(state.cc),
      dts_bccrecipientsconfiguration: JSON.stringify(state.bcc),
    };
  }

  public async saveAuthoringSettings(state: CommunicationAuthoringState): Promise<void> {
    const current = this.getCurrentRecord();
    if (!current || current.entityName !== "dts_emailcommunication") {
      throw new Error("Save this email once from the app header before continuing.");
    }

    await this.ensureTemplateKey();
    await this.webApi.updateRecord(
      "dts_emailcommunication",
      current.id,
      this.buildAuthoringPayload(state, false),
    );
  }

  public async saveCommunication(
    state: CommunicationAuthoringState,
    emailHtml: string,
    activateRuntime = false,
  ): Promise<void> {
    const current = this.getCurrentRecord();
    if (!current || current.entityName !== "dts_emailcommunication") {
      throw new Error("Save this email once from the app header before continuing.");
    }

    await this.ensureTemplateKey();
    // Saving authoring work never implicitly activates a runtime trigger. The
    // caller must make an explicit, validated activation request from the
    // final Review/Test step.
    const runtimeEnabled = Boolean(
      activateRuntime
      && state.trigger.enabled
      && state.trigger.root
      && (state.trigger.message === "Create" || state.trigger.message === "Update")
      && (
        state.to.template?.trim()
        || (Array.isArray(state.to.recipients) && state.to.recipients.length > 0)
      )
      && state.subject.trim()
      && emailHtml.trim(),
    );
    await this.webApi.updateRecord("dts_emailcommunication", current.id, {
      ...this.buildAuthoringPayload(state, runtimeEnabled),
      dts_emailhtml: emailHtml,
    });
  }
}

