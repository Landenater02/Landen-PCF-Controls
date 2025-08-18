

/* eslint-disable */
export class utils {
    private name: string;
    private messages: any[] = [];
    private isListening: boolean = false;
    public static instancesMap: Map<string, object> = new Map<string, object>();
    public appHost: any;


    constructor(name: string) {
        this.name = name;
        this.appHost = window.top;
    }

    public notifyOutputChanged: () => void = () => {
        // This function can be used to notify the framework of output changes
        console.log("Output changed");
    }

    public isInFrame() {
        try {
            return window.self !== window.top;
        } catch {
            return true;
        }
    }

    public isTopWindow() {
        return !this.isInFrame();
    }

    public getMessages(): any[] {
        return [...this.messages];
    }

    public clearMessages() {
        this.messages = [];
        // Notify the framework that outputs have changed
        if (this.notifyOutputChanged) {
            this.notifyOutputChanged();
        }
    }

    startListener() {
        if (this.isListening) {
            return; // Already listening
        }
        
        this.isListening = true;
        
        // Use appHost (window.top) for all message listening
        this.appHost.addEventListener("message", this.handleMessage);
        
        console.log('Message listener started');
    }

    public getInstancesMap(): Map<string, Object> {
        return utils.instancesMap;
    }
    public getInstancesArray(): any[] {
        console.log(Array.from(utils.instancesMap.values()));
        return Array.from(utils.instancesMap.values());
    }

    public getLatestMessage(): any {
        return this.messages.length > 0 ? this.messages[this.messages.length - 1] : null;
    }
    public getCanvasAppOutput(): string {
        return this.getLatestMessage().message.data.value;
    }



    public addInstance(name: string, isCanvas: boolean) {
        const instance = {
            name: name,
            isCanvas: isCanvas
        };
        utils.instancesMap.set(name, instance);
        console.log('Added instance:', instance);
        console.log('Current instances:', this.getInstancesArray());
        
        // Notify the framework that outputs have changed
        if (this.notifyOutputChanged) {
            this.notifyOutputChanged();
        }
    }

    private validateMessage(event: MessageEvent): boolean {
       
       return event.origin === window.location.origin && event.data;
    }

    private handleMessage = (event: MessageEvent) => {
        
        if(!this.validateMessage(event)) {
            return; // Ignore messages that don't match the criteria
        }

        // event.data is already an object, no need to parse
        var message = event.data;

        if(message.action === "handshake") {
            this.addInstance(message.self.name, message.self.isCanvas);
            return; // Don't add handshake messages to the message list
        }
        console.log("validating if");
        console.log(message.target);
        console.log(this.name);
        if(!message.target || (message.target && message.target !== this.name)) {
            return; // Ignore messages not meant for this instance
        }
        
        this.messages.push(event.data);
        console.log('Received message:', event.data);
        
        // Notify the framework that outputs have changed when a new message is received
        if (this.notifyOutputChanged) {
            this.notifyOutputChanged();
        }
    };

    public stopListener() {
        if (this.isListening) {
            // Use appHost (window.top) for removing event listener
            this.appHost.removeEventListener("message", this.handleMessage);
            this.isListening = false;
            console.log('Message listener stopped');
        }
    }

    public postMessage(message: any) {
        console.log('Posting message:', message);
        // Always use appHost (window.top) for posting messages
        this.appHost.postMessage(message, window.location.origin);
    }


    public buildMessage(messageObject: any, senderString: string, targetString: string, action?: string): any{
        if (!action) {
            return {
                action: "message",
                sender: senderString,
                target: targetString,
                message: messageObject
            };
        } else {
            return {
                action: action,
                sender: senderString,
                target: targetString,
                message: messageObject
            };
        }
    }

    public handshake(self: any): void {
        this.postMessage({
            action: "handshake",
            self: self
        });
    }

    public handleMessageInput(input: string): void {
        var parsedPackage = JSON.parse(input);
        console.log(parsedPackage);
        
        // Create the message object directly instead of stringifying and parsing
        const messageToSend = {
            action: "callFunction",
            sender: this.name,
            target: parsedPackage.target,
            message: parsedPackage.message
        };
        
        this.postMessage(messageToSend);
    }

}