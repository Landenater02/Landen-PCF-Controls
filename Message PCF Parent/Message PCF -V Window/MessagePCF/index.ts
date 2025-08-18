/* eslint-disable */
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { MessageHandler, IMessageHandlerProps } from "./MessageHandler";
import * as React from "react";
import { utils } from "./messagePCF";
import { StaticInstancesSchema,StaticOutputSchema } from "./staticData";

export class WindowMessagePCF implements ComponentFramework.ReactControl<IInputs, IOutputs> {
    
    private context: ComponentFramework.Context<IInputs>;
    private state: ComponentFramework.Dictionary;
    private guid: string;
    private name: string;
    private isParent: boolean;
    private utils: utils;
    private previousMessage: string | null = null;
    private isCanvas: boolean;
    private outputData: any;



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
        
        this.context = context;
        this.state = state;

        this.name = this.context.parameters.name.raw || "No Name";
        this.utils = new utils(this.name);
        this.utils.notifyOutputChanged = notifyOutputChanged;
        this.isCanvas = this.context.parameters.isCanvas?.raw ?? false
        // Initialize the isParent flag
        this.isParent = this.utils.isTopWindow();
        this.utils.startListener();
        this.utils.handshake({
            name: this.name,
            isCanvas: this.isCanvas
        });
        
        // Initialize previous message to current value
        this.previousMessage = this.context.parameters.message.raw;
    }

    /**
     * Called when any value in the property bag has changed. This includes field values, data-sets, global values such as container height and width, offline status, control metadata values such as label, visible, etc.
     * @param context The entire property bag available to control via Context Object; It contains values as set up by the customizer mapped to names defined in the manifest, as well as utility functions
     * @returns ReactElement root react element for the control
     */
    public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
        // Update the context
        this.context = context;
        
        // Update isParent status
        this.isParent = this.utils.isTopWindow();
        
        // Check if the message property has changed
        const currentMessage = this.context.parameters.message.raw;
        
        
        if (currentMessage && currentMessage !== this.previousMessage) {
            this.utils.handleMessageInput(currentMessage);
            this.outputData = currentMessage; // Store the sent message in output
        }
        this.previousMessage = currentMessage;
        const props: IMessageHandlerProps = {
            utils: this.utils,
            isParent: this.isParent,
            context: this.context
        };
        console.log(this.utils.getInstancesMap());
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
			instances: StaticInstancesSchema,
            output: StaticOutputSchema
		});
	}
    /**
     * It is called by the framework prior to a control receiving new data.
     * @returns an object based on nomenclature defined in manifest, expecting object[s] for property marked as "bound" or "output"
     */
    public getOutputs(): IOutputs {
        const latestMessage = this.utils.getLatestMessage();
        const outputData = this.outputData || latestMessage;
        
        return {
            instances: this.utils.getInstancesArray(),
            output: outputData,
            canvasAppOutput: this.utils.getCanvasAppOutput()
        };
    }

    /**
     * Called when the control is to be removed from the DOM tree. Controls should use this call for cleanup.
     * i.e. cancelling any pending remote calls, removing listeners, etc.
     */
    public destroy(): void {
        // Clean up message listeners and resources
        if (this.utils) {
            this.utils.stopListener();
        }
    }
}
