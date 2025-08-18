
/* eslint-disable */
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { MessageHandler, IMessageHandlerProps } from "./MessageHandler";
import * as React from "react";
import { DatasetService } from "./DatasetService";

type DataSet = ComponentFramework.PropertyTypes.DataSet;

// Schema for the siblings output object
const SiblingsSchema = {
  $schema: "http://json-schema.org/draft-04/schema#",
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["isCanvas", "guid", "pcfName", "funcs"],
    properties: {
      isCanvas: { type: "boolean" },
      guid: { type: "string" },
      pcfName: { type: "string" },
      funcs: { type: "array", items: { type: "string" } }
    }
  }
};
/*
{
    "value": [
        {
            "isCanvas": false,
            "guid": "d0540782-6e59-4e91-8e5d-70e4666e8d3a",
            "pcfName": "ModelDrivenApp-PCF2",
            "funcs": [
                "updateField"
            ]
        },
        {
            "isCanvas": false,
            "guid": "eccc11fe-e06a-4f78-b2d3-0dcd16710ddc",
            "pcfName": "ModelDrivenApp-PCF1",
            "funcs": [
                "updateField",
                "openPanel"
            ]
        },
        {
            "isCanvas": false,
            "guid": "783e7642-bc18-4b63-94ca-e140987ff791",
            "pcfName": "ModelDrivenApp-PCF2",
            "funcs": [
                "updateField"
            ]
        }
    ],
    "type": 2
}*/


export class MessagePCF implements ComponentFramework.ReactControl<IInputs, IOutputs> {
    private notifyOutputChanged: () => void;
    private sessionId: string = '';
    private guid: string = '';
    private appContext: string = '';
    private instanceName: string = '';
    private context: ComponentFramework.Context<IInputs>;
    private siblingsMap: Map<string, { isCanvas: boolean | undefined, guid: string | undefined, pcfName: string, funcs: string[] | undefined }> = new Map();
    private handshakeComplete: boolean = false;
    private pollingInterval: number | null = null;
    private handshakeStarted: boolean = false;
    private handshakeId: string;
    private handshakeDeletionTimeouts: Map<string, number> = new Map(); // Track multiple deletion timeouts by handshake ID
    private initialized: boolean = false; // Track if we've done our initial setup 
    private datasetService: DatasetService | null = null; // Add DatasetService instance 
    private pcfName: string;
    private executeFunction: string | undefined; // Store the function to execute
    private functionArgs: any = null; // Store the arguments for the function - can be null or any valid JSON
    private actionsMap: Map<string, (data: any) => void> = new Map(); // Map to store actions and their handlers
    private processedRecords: Set<string> = new Set(); // Track records that have been deleted to prevent double deletion
    private _siblingsData: any[] = []; // Store siblings data for output - always initialized as empty array
    private inputSchema: string; // Store the schema string for Canvas apps
    
    // Track previous input values to detect changes
    private previousTriggerSend: string = '';
    private previousTargetSiblingGuid: string = '';
    private previousFunctionToCall: string = '';
    private previousFunctionArguments: string = '';
    private previousTarget: string = '';
    private previousMessage: string = '';

    /**
     * Empty constructor.
     */
    constructor() {
        // Empty
    }

    /**
     * Used to initialize the control instance. Controls can kick off remote server calls and other initialization actions here.
     * Data-set values are not initialized here, use updateView.
     * @param context The entire property bag available to control via Context Object; It contains values as set up by the customizer mapped to property names defined in the manifest, as well as utility functions.
     * @param notifyOutputChanged A callback method to alert the framework that the control has new outputs ready to be retrieved asynchronously.
     * @param state A piece of data that persists in one session for a single user. Can be set at any point in a controls life cycle by calling 'setControlState' in the Mode interface.
     */
    public init(
        context: ComponentFramework.Context<IInputs>,
        notifyOutputChanged: () => void,
        state: ComponentFramework.Dictionary
    ): void {
        this.notifyOutputChanged = notifyOutputChanged;
        this.context = context;

        // Don't do initialization here - wait for updateView where parameters are fully loaded
        console.log('PCF Control init() called - actual initialization will happen in updateView()');
    }

    /**
     * Get user ID in a way that works for both Canvas and Model-driven apps
     */
    private getUserId(context: ComponentFramework.Context<IInputs>): string {
        return (context.parameters.CurrentUserId.raw ?? context.userSettings.userId ?? "ERROR").replace(/[{}]/g, "").toLowerCase();
    }

    /**
     * Initialize the control with proper values - called from updateView when parameters are available
     */
    private initializeControl(context: ComponentFramework.Context<IInputs>): void {
        if (this.initialized) {
            return; // Already initialized
        }

        console.log('Initializing PCF Control with full context...');

        // Initialize DatasetService
        this.datasetService = new DatasetService(context);

        // Get user ID in a way that works for both Canvas and Model-driven apps
        const userId = this.getUserId(context);
        this.sessionId = userId + "-" + new Date().toISOString().slice(0, 10).replace(/-/g, "");

        this.guid = crypto.randomUUID();

        // Determine hosting environment
        this.appContext = this.context.parameters.appContext?.raw ?? 'canvas';
        this.instanceName = this.context.parameters.instanceName?.raw ?? 'PCFControl';


        this.pcfName = (this.appContext + "-" + this.instanceName).replace(/\s/g, ""); // I.E modeldrivenapp-detailstab
        console.log(`PCF Control initialized. Session ID: ${this.sessionId}, GUID: ${this.guid}, App Context: ${this.appContext}, Instance Name: ${this.instanceName}, PCF Name: ${this.pcfName}`);
        // Mark handshake as complete initially - will be set to false when we actually start handshake
        this.handshakeComplete = true;

        // Initialize schema string for Canvas apps
        this.inputSchema = JSON.stringify(SiblingsSchema);
        console.log('Schema initialized for Canvas apps:', this.inputSchema);

        // Initialize empty siblings output immediately when control is initialized
        this.updateSiblingsOutput();
        console.log('Control initialized with empty siblings output');

        this.initialized = true;
    }

    /**
     * Initialize the handshake process
     */
    private async initializeHandshake(): Promise<void> {
        try {
            // Only attempt handshake if we have a dataset and are not in design mode
            if (this.context.parameters.dataset && this.context.parameters.dataset.getTargetEntityType()) {
                // Send our handshake message
                await this.sendHandshakeMessage();

                // Start continuous message polling immediately
                this.startMessagePolling();

                console.log('Handshake message sent and continuous polling started');
            } else {
                console.log('Skipping handshake - no dataset available or in design mode');
            }

            this.handshakeComplete = true;
            
            // Initialize siblings output (empty initially) and ensure outputs are available
            this.updateSiblingsOutput();
            console.log('Handshake initialization complete, outputs initialized');
            
        } catch (error) {
            console.warn('Error during handshake initialization (this may be expected during form design):', error);
            this.handshakeComplete = true; // Continue even if handshake fails
            
            // Still initialize outputs even if handshake fails
            this.updateSiblingsOutput();
            console.log('Handshake failed but outputs initialized');
        }
    }

    /**
     * Get the logical name for the target column
     */
    private getTargetColumnName(): string {
        try {
            const targetLogicalName = this.context?.parameters?.Targetlogicalname?.raw;
            return targetLogicalName || "target"; // fallback to default
        } catch (error) {
            return "target"; // fallback if context not available
        }
    }

    /**
     * Get the logical name for the message column
     */
    private getMessageColumnName(): string {
        try {
            const messageLogicalName = this.context?.parameters?.Messagelogicalname?.raw;
            return messageLogicalName || "message"; // fallback to default
        } catch (error) {
            return "message"; // fallback if context not available
        }
    }



    /**
     * Send handshake message to announce this instance
     */
    private async sendHandshakeMessage(): Promise<void> {
        try {
            if (!this.context.parameters.dataset) {
                console.warn("Dataset is not available for handshake - this may be expected during form design or in Canvas apps without datasets");
                return; // Don't throw error, just skip handshake
            }
           

            const dataset: DataSet = this.context.parameters.dataset;
            const entityLogicalName = dataset.getTargetEntityType();

            if (!entityLogicalName) {
                console.warn("Unable to determine target entity type for handshake - may be in design mode or Canvas app without entity binding");
                return; // Don't throw error, just skip handshake
            }


            const targetColumnName = this.getTargetColumnName();
            const messageColumnName = this.getMessageColumnName();

            const handshakeData = {
                [targetColumnName]: JSON.stringify({ sessionId: this.sessionId }),
                [messageColumnName]: this.buildhandshakeMessage()
            };

            // Use DatasetService to create the handshake record
            if (this.datasetService) {
                const result = await this.datasetService.createRecord(handshakeData);
                const currentHandshakeId = result.id;
                this.handshakeId = currentHandshakeId; // Keep track of the most recent handshake
                console.log("Handshake message sent successfully:", currentHandshakeId);
                if(this.context.parameters.isCanvas?.raw === true) {
                    console.log("canvas app - handshake ID:", currentHandshakeId);
                    console.log("all active timeouts:", Array.from(this.handshakeDeletionTimeouts.keys()));
                }
                
                // Delete our own handshake message after sending (track each timeout separately)
                if (currentHandshakeId) {
                    const timeoutId = window.setTimeout(() => {
                        console.log(`Deleting handshake ${currentHandshakeId} after timeout`);
                        this.markMessageAsProcessed(currentHandshakeId).catch(error => {
                            console.error(`Failed to delete handshake message ${currentHandshakeId}:`, error);
                        }).finally(() => {
                            // Remove this timeout from tracking
                            this.handshakeDeletionTimeouts.delete(currentHandshakeId);
                            console.log(`Removed timeout for handshake ${currentHandshakeId}`);
                        });
                    }, 5000); // Wait 5 seconds before deleting our own handshake
                    
                    // Track this timeout
                    this.handshakeDeletionTimeouts.set(currentHandshakeId, timeoutId);
                    console.log(`Added timeout for handshake ${currentHandshakeId}, total active: ${this.handshakeDeletionTimeouts.size}`);
                }

            } else {
                console.warn("DatasetService not initialized");
            }

        } catch (error) {
            console.warn("Could not send handshake message (this may be expected during form design or in Canvas apps):", error);
            // Don't re-throw the error - allow the control to continue loading
        }
    }

    private buildhandshakeMessage(): String {
        if (!this.context.parameters.functions?.raw) {
            console.warn("Functions parameter is not set, using default functions");
            // Use default functions if not set
            var data = {
                isCanvas: this.context.parameters.isCanvas?.raw ?? false,
                guid: this.guid,
                pcfName: this.pcfName,
                funcs: ["updateField"] // Default function
            };
        } else {
            var data = {
                isCanvas: this.context.parameters.isCanvas?.raw ?? false, // whether this is a Canvas app
                guid: this.guid, // Unique identifier for this instance
                pcfName: this.pcfName, // Name of the PCF control instance
                funcs: this.context.parameters.functions?.raw.split(",") ?? ["updateField"] // array of functions available to this instance
            };
        }
        
        console.log("Handshake data:", data);

        return this.buildMessageBody("handshake", data);
    }

    /**
     * Start continuous polling for all types of messages
     */
    private startMessagePolling(): void {
        if (this.pollingInterval) {
            return; // Already polling
        }

        this.pollingInterval = window.setInterval(() => {
            this.pollForAllMessages();
        }, 2000); // Poll every 2 seconds instead of 1 to reduce load and allow for cleanup

        console.log('Started continuous message polling (every 2 seconds)');
    }

    /**
     * Stop message polling
     */
    private stopMessagePolling(): void {
        if (this.pollingInterval) {
            window.clearInterval(this.pollingInterval);
            this.pollingInterval = null;
            console.log('Stopped message polling');
        }
    }

    /**
     * Unified polling method that handles all message types
     */
    private async pollForAllMessages(): Promise<void> {
        try {
            if (!this.context.parameters.dataset) {
                return;
            }

            this.context.parameters.dataset.refresh();

            const dataset = this.context.parameters.dataset;
            const targetColumnName = this.getTargetColumnName();
            const messageColumnName = this.getMessageColumnName();

            // Log how many records we're checking
            const recordCount = dataset.sortedRecordIds.length;
            if (recordCount > 0) {
                console.log(`Polling: Checking ${recordCount} records for messages...`);
            }

            // Look through recent records for all types of messages
            dataset.sortedRecordIds.forEach(recordId => {
                const record = dataset.records[recordId];

                try {
                    const targetValue = record.getValue(targetColumnName);
                    const messageValue = record.getValue(messageColumnName);

                    if (targetValue && messageValue &&
                        typeof targetValue === 'string' && typeof messageValue === 'string') {

                        const targetObj = JSON.parse(targetValue);
                        const messageObj = JSON.parse(messageValue);

                        // Handle handshake messages
                        if (targetObj.sessionId === this.sessionId &&
                            messageObj.action === "handshake" &&
                            messageObj.data.guid !== this.guid) {

                            console.log(`Processing handshake from ${messageObj.data.pcfName} (${messageObj.data.guid})`);
                            this.handleHandshakeMessage(messageObj.data, recordId);
                        }

                        // Handle function call messages targeted at this instance
                        if (targetObj.sessionId === this.sessionId &&
                            targetObj.targetGuid === this.guid &&
                            messageObj.action === 'callFunction') {

                            console.log(`Processing function call: ${messageObj.data.functionName} from record ${recordId}`);
                            
                            // Check if already processed
                            if (this.processedRecords.has(recordId)) {
                                console.log(`Record ${recordId} already processed, skipping...`);
                                return;
                            }

                            this.handleFunctionExecution(messageObj.data);

                            // Delete the processed message
                            this.markMessageAsProcessed(recordId).catch(error => {
                                console.error('Failed to delete processed message:', error);
                            });
                        }
                    }
                } catch (parseError) {
                    // Skip invalid JSON records - don't log this as it's common
                }
            });

        } catch (error) {
            console.error("Error polling for messages:", error);
        }
    }

    /**
     * Handle incoming handshake message
     */
    private handleHandshakeMessage(data: any, recordId: string): void {
        try {
            console.log('Processing handshake message:', data);
            
            const { guid, pcfName, funcs, isCanvas } = data;

            if (!guid || !pcfName) {
                console.warn('Invalid handshake data - missing required fields:', data);
                return;
            }

            if (this.siblingsMap.has(guid)) {
                console.log(`Sibling already exists, Name: ${pcfName}`);
                return;
            }

            // Add to siblings map
            this.siblingsMap.set(guid, {
                isCanvas: isCanvas,
                guid: guid,
                pcfName: pcfName,
                funcs: funcs || []
            });

            console.log(`Found new sibling: ${pcfName} (${guid}) with functions: ${funcs?.join(', ') || 'None'}`);
            console.log(`Total siblings now: ${this.siblingsMap.size}`);
            
            // Update siblings data for output
            this.updateSiblingsOutput();
            
            // Check if there are any active handshake deletion timeouts
            if (this.handshakeDeletionTimeouts.size > 0) {
                if(this.context.parameters.isCanvas?.raw === true) {
                    console.log("canvas app - active timeouts:", this.handshakeDeletionTimeouts.size);
                }
                console.log(`Waiting for ${this.handshakeDeletionTimeouts.size} existing handshake deletion timeout(s) to complete before sending counter handshake...`);
                
                // Wait for all existing timeouts to complete, then send counter handshake
                const checkTimeouts = () => {
                    if (this.handshakeDeletionTimeouts.size > 0) {
                        // Timeouts still active, check again in 500ms
                        setTimeout(checkTimeouts, 500);
                    } else {
                        // All timeouts completed, now safe to send counter handshake
                        console.log("All previous handshake deletions completed, sending counter handshake now");
                        this.sendHandshakeMessage().catch(error => {
                            console.error('Failed to send counter handshake:', error);
                        });
                    }
                };
                checkTimeouts();
            } else {
                // No existing timeouts, safe to send immediately
                console.log("sending counter handshake message");
                this.sendHandshakeMessage().catch(error => {
                    console.error('Failed to send counter handshake:', error);
                });
            }
            
        } catch (error) {
            console.error('Error handling handshake message:', error);
        }
    }

    /**
     * Handle incoming function execution request
     */
    private handleFunctionExecution(data: any): void {
        try {
            const { functionName, args } = data;

            console.log(`Received function execution request: ${functionName} with args:`, args);

            // Set output parameters for external JavaScript to access
            this.executeFunction = functionName;
            // Store args as received - can be null, undefined, object, array, or any other structure
            this.functionArgs = args;

            // Notify that outputs have changed
            this.notifyOutputChanged();

            console.log(`Function execution outputs set: ${functionName}`, this.functionArgs);
        } catch (error) {
            console.error("Error handling function execution:", error);
        }
    }



    /**
     * Call a function on a sibling PCF control
     */
    public async callSiblingFunctionAsync(siblingGuid: string, functionName: string, args: any | null): Promise<void> {
        try {
            const sibling = this.siblingsMap.get(siblingGuid);
            if (!sibling || !sibling.funcs?.includes(functionName)) {
                throw new Error(`Function '${functionName}' not available on sibling ${siblingGuid}`);
            }

            console.log(`Calling function '${functionName}' on sibling ${siblingGuid} with args:`, args);

            await this.sendMessageToTarget(siblingGuid, "callFunction", {
                functionName: functionName,
                args: args
            });

            console.log(`Successfully sent function call to ${siblingGuid}`);
        } catch (error) {
            console.error("Error calling sibling function:", error);
            throw error;
        }
    }

    private buildMessageBody(action: string, data: any): String {

        return JSON.stringify({
            action: action,
            data: data
        })
    }

    private buildTargetBody(targetGuid: string): String {
        return JSON.stringify({
            sessionId: this.sessionId,
            targetGuid: targetGuid
        })
    }


    private buildRecord(action: string, data: any, targetGuid: string): any {
        return {
            [this.getTargetColumnName()]: this.buildTargetBody(targetGuid),
            [this.getMessageColumnName()]: this.buildMessageBody(action, data)
        };
    }

    /**
     * Send a message to a specific target
     */
    public async sendMessageToTarget(targetGuid: string, action: string, data: any): Promise<void> {
        if (!this.datasetService || !this.datasetService.isDatasetAvailable())
            throw new Error("Dataset is not available");


        const messageData = this.buildRecord(action, data, targetGuid);

        try {
            const result = await this.datasetService.createRecord(messageData);
            console.log("Message sent successfully to target:", targetGuid, result.id);
        } catch (error) {
            console.error("Error sending message to target:", error);
            throw error;
        }
    }

    /**
     * Delete a message record after processing
     */
    public async markMessageAsProcessed(recordId: string): Promise<void> {
        // Check if this record has already been processed
        if (this.processedRecords.has(recordId)) {
            console.log("Record already processed, skipping deletion:", recordId);
            return;
        }

        if (!this.datasetService || !this.datasetService.isDatasetAvailable()) {
            throw new Error("Dataset is not available");
        }

        try {
            // Mark as processed before attempting deletion
            this.processedRecords.add(recordId);
            console.log(`Marking record ${recordId} as processed and deleting...`);
            
            await this.datasetService.deleteRecord(recordId);
            console.log("Message record deleted after processing:", recordId);
            
            // Small delay to ensure dataset is updated before next polling cycle
            await new Promise(resolve => setTimeout(resolve, 100));
            
        } catch (error) {
            // If deletion fails, remove from processed set so we can try again
            this.processedRecords.delete(recordId);
            console.error("Error deleting processed message:", error);
            throw new Error("Error deleting processed message");
        }
    }

    public hasUserId(context: ComponentFramework.Context<IInputs>): boolean {
        return !!(context.parameters?.CurrentUserId?.raw || context.userSettings?.userId);
    }

    /**
     * Monitor input parameter changes for external message sending control
     */
    private monitorInputChanges(context: ComponentFramework.Context<IInputs>): void {
        try {
            const currentTriggerSend = context.parameters.triggerSend?.raw || '';
            const currentTargetSiblingGuid = context.parameters.targetSiblingGuid?.raw || '';
            const currentFunctionToCall = context.parameters.functionToCall?.raw || '';
            const currentFunctionArguments = context.parameters.functionArguments?.raw || '';
            const currentTarget = context.parameters.target?.raw || '';
            const currentMessage = context.parameters.message?.raw || '';

            // Check if triggerSend has changed (this triggers message/function sending)
            if (currentTriggerSend !== this.previousTriggerSend && currentTriggerSend) {
                console.log('Trigger send detected:', currentTriggerSend);
                
                // Determine if this is a function call or regular message
                if (currentTargetSiblingGuid && currentFunctionToCall) {
                    // Function call
                    this.handleExternalFunctionCall(currentTargetSiblingGuid, currentFunctionToCall, currentFunctionArguments);
                } else if (currentTarget && currentMessage) {
                    // Regular message
                    this.handleExternalMessage(currentTarget, currentMessage);
                } else {
                    console.warn('Trigger send activated but missing required parameters');
                }
            }

            // Update previous values
            this.previousTriggerSend = currentTriggerSend;
            this.previousTargetSiblingGuid = currentTargetSiblingGuid;
            this.previousFunctionToCall = currentFunctionToCall;
            this.previousFunctionArguments = currentFunctionArguments;
            this.previousTarget = currentTarget;
            this.previousMessage = currentMessage;

        } catch (error) {
            console.error('Error monitoring input changes:', error);
        }
    }

    /**
     * Manually refresh siblings output (for debugging)
     */
    public refreshSiblingsOutput(): void {
        console.log(`Manual siblings refresh triggered: ${this.siblingsMap.size} siblings available`);
        this.updateSiblingsOutput();
    }

    /**
     * Update siblings output data and notify framework
     */
    private updateSiblingsOutput(): void {
        // Convert siblings map to array for output
        this._siblingsData = Array.from(this.siblingsMap.values()).map(sibling => ({
            isCanvas: sibling.isCanvas,
            guid: sibling.guid,
            pcfName: sibling.pcfName,
            funcs: sibling.funcs || []
        }));

        console.log(`Siblings output updated: ${this._siblingsData.length} total siblings`);
        console.log('Current siblings data:', this._siblingsData);
        this.notifyOutputChanged();
        console.log('Framework notified of output changes');
    }

    /**
     * Update input schema for Canvas apps (similar to Canvas Grid example)
     */
    private updateInputSchemaIfChanged(): void {
        const newSchema = JSON.stringify(SiblingsSchema);
        if (newSchema !== this.inputSchema) {
            this.inputSchema = newSchema;
            console.log('Schema updated for Canvas apps:', this.inputSchema);
            this.notifyOutputChanged();
        }
    }

    /**
     * Clear siblings output data and notify framework
     */
    private clearSiblingsOutput(): void {
        this._siblingsData = [];
        console.log('Siblings output cleared');
        this.notifyOutputChanged();
    }

    /**
     * Force initialize outputs for debugging
     */
    public forceInitializeOutputs(): void {
        console.log('Force initializing outputs...');
        if (!this._siblingsData) {
            this._siblingsData = [];
        }
        this.notifyOutputChanged();
        console.log('Outputs force initialized');
    }

    /**
     * Add test data for debugging Canvas app issues
     */
    public addTestSibling(): void {
        console.log('Adding test sibling for debugging...');
        const testSibling = {
            isCanvas: true,
            guid: 'test-guid-123',
            pcfName: 'test-control',
            funcs: ['testFunction1', 'testFunction2']
        };
        
        this.siblingsMap.set('test-guid-123', testSibling);
        this.updateSiblingsOutput();
        console.log('Test sibling added:', testSibling);
    }

    /**
     * Manually trigger handshake for debugging (can be called from Canvas apps)
     */
    public forceHandshake(): void {
        console.log('Force triggering handshake...');
        if (this.context.parameters.dataset && !this.handshakeStarted) {
            this.handshakeStarted = true;
            this.handshakeComplete = false;
            this.initializeHandshake().catch(error => {
                console.warn('Forced handshake failed:', error);
                this.handshakeComplete = true;
                this.updateSiblingsOutput();
            });
        } else if (!this.context.parameters.dataset) {
            console.log('Cannot force handshake - no dataset available');
        } else {
            console.log('Handshake already started or completed');
        }
    }

    /**
     * Handle external function call request
     */
    private async handleExternalFunctionCall(targetGuid: string, functionName: string, argumentsJson: string): Promise<void> {
        try {
            console.log(`External function call: ${functionName} on ${targetGuid} with args: ${argumentsJson}`);
            
            // Parse arguments
            let args: any = null;
            if (argumentsJson && argumentsJson.trim()) {
                try {
                    args = JSON.parse(argumentsJson);
                } catch (parseError) {
                    console.error('Invalid JSON arguments:', parseError);
                    return;
                }
            }

            // Call the function
            await this.callSiblingFunctionAsync(targetGuid, functionName, args);
            console.log('External function call completed successfully');

        } catch (error) {
            console.error('Error handling external function call:', error);
        }
    }

    /**
     * Handle external message request
     */
    private async handleExternalMessage(target: string, message: string): Promise<void> {
        try {
            console.log(`External message: ${message} to ${target}`);
            
            // Create message data
            const messageData = {
                content: message,
                timestamp: new Date().toISOString(),
                source: 'external'
            };

            // Send message to target
            await this.sendMessageToTarget(target, 'externalMessage', messageData);
            console.log('External message sent successfully');

        } catch (error) {
            console.error('Error handling external message:', error);
        }
    }



    /**
     * Called when any value in the property bag has changed. This includes field values, data-sets, global values such as container height and width, offline status, control metadata values such as label, visible, etc.
     * @param context The entire property bag available to control via Context Object; It contains values as set up by the customizer mapped to names defined in the manifest, as well as utility functions
     * @returns ReactElement root react element for the control
     */
    public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
        // Update context reference
        this.context = context;

        // Update DatasetService context if it exists
        if (this.datasetService) {
            this.datasetService.updateContext(context);
        }

        // Update schema for Canvas apps (similar to Canvas Grid example)
        this.updateInputSchemaIfChanged();

        // Initialize the control with full context and parameters (only once)
        if (!this.initialized && this.hasUserId(context)) {

            this.initializeControl(context);
        }
        else if (!this.initialized) {
            return React.createElement("div", { style: { color: 'red' } }, "User ID not available yet - please ensure CurrentUserId parameter is set in Canvas apps or you are not in design mode.");
        }
        // Microsoft pattern: Start handshake only when we have full context and dataset
        if (this.initialized && !this.handshakeStarted && context.parameters.dataset) {
            this.handshakeStarted = true;
            this.handshakeComplete = false;
            console.log('Starting handshake process...');
            // Start handshake asynchronously - don't block UI rendering
            this.initializeHandshake().catch(error => {
                console.warn('Handshake failed, but continuing:', error);
                this.handshakeComplete = true;
                // Ensure outputs are still available even if handshake fails
                this.updateSiblingsOutput();
            });
        } else if (this.initialized && !this.handshakeStarted) {
            console.log('No dataset available for handshake, ensuring outputs are initialized');
            this.handshakeStarted = true; // Mark as started to prevent retry
            this.handshakeComplete = true; // Mark as complete since no handshake needed
            this.updateSiblingsOutput(); // Still provide outputs even without handshake
        }

        // Monitor input parameters for external message sending (Canvas/Model-driven input control)
        if (this.initialized) {
            this.monitorInputChanges(context);
        }

        // Note: Message polling is handled by the interval-based system started in initializeHandshake()
        // Don't call pollForAllMessages() here as it would cause excessive polling

        const props: IMessageHandlerProps = {
            dataset: context.parameters.dataset,
            sessionId: this.sessionId || 'design-mode',
            controlInstanceId: this.guid || 'design-guid',
            siblingsMap: this.siblingsMap || new Map(),
            pcfName: this.pcfName,
            handshakeComplete: this.handshakeComplete !== undefined ? this.handshakeComplete : true,
            targetColumnName: this.getTargetColumnName(),
            messageColumnName: this.getMessageColumnName(),
            onSendMessage: this.sendMessageToTarget.bind(this),
            onMarkMessageAsProcessed: this.markMessageAsProcessed.bind(this),
            onCallSiblingFunction: this.callSiblingFunctionAsync.bind(this)
        };
        return React.createElement(
            MessageHandler, props
        );
    }


    /**
     * It is called by the framework prior to a control init to get the output object(s) schema
     * @param context The entire property bag available to control via Context Object; It contains values as set up by the customizer mapped to names defined in the manifest, as well as utility functions
     * @returns an object schema based on nomenclature defined in manifest
     */
    public async getOutputSchema(context: ComponentFramework.Context<IInputs>): Promise<Record<string, unknown>> {
        return Promise.resolve({
            siblings: SiblingsSchema,
        });
    }



    /**
     * It is called by the framework prior to a control receiving new data.
     * @returns an object based on nomenclature defined in manifest, expecting object[s] for property marked as "bound" or "output"
     */
    public getOutputs(): IOutputs {
        const siblingsCount = this._siblingsData.length;
        const isCanvas = this.context?.parameters?.isCanvas?.raw;
        
        console.log(`getOutputs called: returning ${siblingsCount} siblings, executeFunction: ${this.executeFunction}`);
        console.log(`Canvas app context: ${isCanvas}, App context: ${this.appContext}`);
        console.log('Siblings data being returned:', this._siblingsData);
        console.log('Siblings map size:', this.siblingsMap.size);

        // Add extra debug info for Canvas apps
        if (isCanvas && siblingsCount === 0 && this.siblingsMap.size > 0) {
            console.warn('⚠️  CANVAS ISSUE: Siblings map has data but output array is empty!');
            console.log('Siblings map contents:', Array.from(this.siblingsMap.entries()));
            // Force update
            this.updateSiblingsOutput();
        }

        const outputs = {
            executeFunction: this.executeFunction ?? undefined,
            functionArgs: this.functionArgs ?? { data: null },
            siblings: this._siblingsData
        };

        console.log('Complete outputs object:', outputs);
        return outputs;
    }



    /**
     * Called when the control is to be removed from the DOM tree. Controls should use this call for cleanup.
     * i.e. cancelling any pending remote calls, removing listeners, etc.
     */
    public destroy(): void {
        
        // Stop unified message polling
        this.stopMessagePolling();
        
        // Clear all handshake deletion timeouts
        this.handshakeDeletionTimeouts.forEach((timeoutId, handshakeId) => {
            window.clearTimeout(timeoutId);
            console.log(`Cleared timeout for handshake ${handshakeId}`);
        });
        this.handshakeDeletionTimeouts.clear();
        
        // Clear siblings map and update outputs
        this.siblingsMap.clear();
        this.clearSiblingsOutput();
        
        // Clear processed records tracking
        this.processedRecords.clear();

        console.log("PCF control destroyed and cleaned up");
    }


}
