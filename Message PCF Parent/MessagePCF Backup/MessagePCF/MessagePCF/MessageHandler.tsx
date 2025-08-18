/* eslint-disable */
import * as React from 'react';
import { Label, Dropdown, Option, Button, Input, Field } from '@fluentui/react-components';

export interface IMessageHandlerProps {
  dataset?: ComponentFramework.PropertyTypes.DataSet;
  sessionId?: string;
  pcfName?: string;
  controlInstanceId?: string;
  siblingsMap?: Map<string, { isCanvas: boolean | undefined, guid: string | undefined, pcfName: string | undefined, funcs: string[] | undefined }>;
  handshakeComplete?: boolean;
  targetColumnName?: string;
  messageColumnName?: string;
  onSendMessage?: (targetGuid: string, action: string, data: any) => Promise<void>;
  onMarkMessageAsProcessed?: (recordId: string) => Promise<void>;
  onCallSiblingFunction?: (siblingGuid: string, functionName: string, args: any | null) => Promise<void>;
}

interface IMessageHandlerState {
  selectedSiblingGuid: string;
  selectedFunctionName: string;
  functionArgs: string;
  messageContent: string;
  lastSentMessage: string;
  sendingMessage: boolean;
  receivedMessages: Array<{
    id: string;
    fromGuid: string;
    action: string;
    data: any;
    timestamp: string;
  }>;
}


export class MessageHandler extends React.Component<IMessageHandlerProps, IMessageHandlerState> {
  state: IMessageHandlerState = {
    selectedSiblingGuid: '',
    selectedFunctionName: '',
    functionArgs: '',
    messageContent: '',
    lastSentMessage: '',
    sendingMessage: false,
    receivedMessages: []
  };

  private handleSiblingSelection = (event: any, data: any) => {
    this.setState({ selectedSiblingGuid: data.optionValue || '', selectedFunctionName: '' });
  };

  private handleFunctionSelection = (event: any, data: any) => {
    this.setState({ selectedFunctionName: data.optionValue || '' });
  };

  private handleFunctionArgsChange = (event: any) => {
    this.setState({ functionArgs: event.target.value });
  };

  private getAvailableFunctions = (): string[] => {
    if (!this.state.selectedSiblingGuid || !this.props.siblingsMap) {
      return [];
    }
    
    const sibling = Array.from(this.props.siblingsMap.values()).find(s => s.guid === this.state.selectedSiblingGuid);
    return sibling?.funcs || [];
  };

  private handleMessageChange = (event: any) => {
    this.setState({ messageContent: event.target.value });
  };

  // Method to check for incoming messages targeted at this control
  private checkForIncomingMessages = () => {
    const { dataset, controlInstanceId } = this.props;
    
    if (!dataset || !controlInstanceId) return;

    // Get dynamic column names from props
    const targetColumnName = this.props.targetColumnName || "target";
    const messageColumnName = this.props.messageColumnName || "message";
 
    
    // Helper function to find the actual column name in the dataset
    const findColumnName = (preferredName: string, fallbackNames: string[]) => {
      if (dataset) {
        // First try the preferred name
        const exactMatch = dataset.columns.find(col => col.name === preferredName);
        if (exactMatch) return preferredName;
        
        // Then try fallback names
        for (const fallback of fallbackNames) {
          const fallbackMatch = dataset.columns.find(col => col.name === fallback);
          if (fallbackMatch) return fallback;
        }
        
        // Try to find by display name (case insensitive)
        const displayMatch = dataset.columns.find(col => 
          col.displayName?.toLowerCase().includes(preferredName.toLowerCase())
        );
        if (displayMatch) return displayMatch.name;
      }
      
      return preferredName;
    };
    
    // Find actual column names in the dataset
    const actualTargetColumn = findColumnName(targetColumnName, ['target', 'new_target', 'cr77e_target']);
    const actualMessageColumn = findColumnName(messageColumnName, ['message', 'new_message', 'cr77e_message']);

    // Check dataset for unprocessed messages targeted at this control
    const newMessages: Array<{
      id: string;
      fromGuid: string;
      action: string;
      data: any;
      timestamp: string;
    }> = [];

    dataset.sortedRecordIds.forEach(recordId => {
      const record = dataset.records[recordId];
      
      try {
        const targetValue = record.getValue(actualTargetColumn);
        const messageValue = record.getValue(actualMessageColumn);
        
        if (targetValue && messageValue && 
            typeof targetValue === 'string' && typeof messageValue === 'string') {
          
          const targetObj = JSON.parse(targetValue);
          const messageObj = JSON.parse(messageValue);
          
          
          
          if (targetObj.targetGuid === controlInstanceId && 
              messageObj.action !== 'handshake') { // Exclude handshake messages
            
            // Check if we've already received this message
            const existingMessage = this.state.receivedMessages.find(msg => 
              msg.fromGuid === messageObj.fromGuid && 
              msg.timestamp === messageObj.timestamp
            );
            
            if (!existingMessage) {
              console.log('Found new incoming message:', messageObj);
              newMessages.push({
                id: recordId,
                fromGuid: messageObj.fromGuid,
                action: messageObj.action,
                data: messageObj.data,
                timestamp: messageObj.timestamp
              });
            }
          }
        }
      } catch (error) {
        // Skip malformed records
        console.warn('Error parsing message record:', error);
      }
    });

    // Add new messages to state
    if (newMessages.length > 0) {
      this.setState(prevState => ({
        receivedMessages: [...prevState.receivedMessages, ...newMessages]
      }));
      
      console.log(`Received ${newMessages.length} new messages:`, newMessages);
      
      // Note: Message deletion is handled by the main polling loop in index.ts
      // to prevent duplicate deletion attempts
    }
  };

  // Note: Message checking is now handled by the main polling system in index.ts
  // This prevents duplicate polling and infinite message processing loops
  // UI now displays sample data - actual message sending is controlled via input parameters

  private clearReceivedMessages = () => {
    this.setState({ receivedMessages: [] });
  };

  // Sample data for demonstration
  private getSampleSiblings = () => {
    return [
      { guid: 'sample-guid-1', pcfName: 'Canvas-Instance1', funcs: ['updateField', 'refreshData', 'showNotification'] },
      { guid: 'sample-guid-2', pcfName: 'ModelDriven-DetailsTab', funcs: ['validateData', 'saveRecord'] },
      { guid: 'sample-guid-3', pcfName: 'Canvas-Instance2', funcs: ['updateField', 'calculateTotals'] }
    ];
  };

  private getSampleMessages = () => {
    return [
      {
        id: 'sample-msg-1',
        fromGuid: 'sample-guid-1',
        action: 'functionCall',
        data: { functionName: 'updateField', args: { fieldName: 'amount', value: 100 } },
        timestamp: new Date(Date.now() - 30000).toISOString()
      },
      {
        id: 'sample-msg-2', 
        fromGuid: 'sample-guid-2',
        action: 'notification',
        data: { message: 'Record saved successfully', type: 'success' },
        timestamp: new Date(Date.now() - 60000).toISOString()
      }
    ];
  };

  private handleCallFunction = async () => {
    if (!this.state.selectedSiblingGuid || !this.state.selectedFunctionName) {
      alert('Please select a sibling and function');
      return;
    }

    if (!this.props.onCallSiblingFunction) {
      alert('Function calling not available');
      return;
    }

    this.setState({ sendingMessage: true });

    try {
      // Parse arguments from JSON string - can be any valid JSON structure or null
      let args: any | null = null;
      if (this.state.functionArgs.trim()) {
        try {
          args = JSON.parse(this.state.functionArgs);
          // Args can now be any valid JSON: object, array, string, number, boolean, etc.
        } catch (error) {
          alert('Invalid JSON arguments. Please enter valid JSON (object, array, string, etc.) or leave empty for null.');
          this.setState({ sendingMessage: false });
          return;
        }
      }

      // Call the function on the selected sibling
      await this.props.onCallSiblingFunction(this.state.selectedSiblingGuid, this.state.selectedFunctionName, args);
      
      this.setState({ 
        lastSentMessage: `Called "${this.state.selectedFunctionName}" on ${this.state.selectedSiblingGuid} with args: ${args === null ? 'null' : JSON.stringify(args)}`,
        selectedFunctionName: '',
        functionArgs: '',
        sendingMessage: false
      });
    } catch (error) {
      console.error('Error calling function:', error);
      alert('Failed to call function: ' + (error as Error).message);
      this.setState({ sendingMessage: false });
    }
  };

  private handleSendMessage = async () => {
    if (!this.state.selectedSiblingGuid || !this.state.messageContent) {
      alert('Please select a sibling and enter a message');
      return;
    }

    if (!this.props.onSendMessage) {
      alert('Send message function not available');
      return;
    }

    this.setState({ sendingMessage: true });

    try {
      // Create message data object with user input
      const messageData = {
        content: this.state.messageContent
      };

      // Send message to selected sibling
      await this.props.onSendMessage(this.state.selectedSiblingGuid, 'testMessage', messageData);
      
      this.setState({ 
        lastSentMessage: `Sent "${this.state.messageContent}" to ${this.state.selectedSiblingGuid}`,
        messageContent: '',
        sendingMessage: false
      });
    } catch (error) {
      console.error('Error sending message:', error);
      alert('Failed to send message: ' + (error as Error).message);
      this.setState({ sendingMessage: false });
    }
  };

  public render(): React.ReactNode {
    const { dataset } = this.props;
    
    // Filter by sessionId - use the sessionId from props, or fallback to hardcoded value for testing
    const targetSessionId = this.props.sessionId || "1d64b4cf-2c6c-45aa-afe4-e1f9cabe8574";
    
    // Get dynamic column names from props
    const targetColumnName = this.props.targetColumnName || "target";
    const messageColumnName = this.props.messageColumnName || "message";
    
    // Helper function to find the actual column name in the dataset
    const findColumnName = (preferredName: string, fallbackNames: string[]) => {
      if (dataset) {
        // First try the preferred name
        const exactMatch = dataset.columns.find(col => col.name === preferredName);
        if (exactMatch) return preferredName;
        
        // Then try fallback names
        for (const fallback of fallbackNames) {
          const fallbackMatch = dataset.columns.find(col => col.name === fallback);
          if (fallbackMatch) {
            console.log(`Using fallback column name: ${fallback} instead of ${preferredName}`);
            return fallback;
          }
        }
        
        // Try to find by display name (case insensitive)
        const displayMatch = dataset.columns.find(col => 
          col.displayName?.toLowerCase().includes(preferredName.toLowerCase())
        );
        if (displayMatch) {
          console.log(`Using column by display name: ${displayMatch.name} for ${preferredName}`);
          return displayMatch.name;
        }
      }
      
      console.warn(`Column not found: ${preferredName}, using as-is`);
      return preferredName;
    };
    
    // Find actual column names in the dataset
    const actualTargetColumn = findColumnName(targetColumnName, ['target', 'new_target', 'cr77e_target']);
    const actualMessageColumn = findColumnName(messageColumnName, ['message', 'new_message', 'cr77e_message']);
    


    // Convert siblings map to dropdown options
    const siblingOptions = this.props.siblingsMap ? 
      Array.from(this.props.siblingsMap.entries()).map(([siblingGuid, sibling]) => ({
        key: sibling.guid || siblingGuid,
        text: `${sibling.pcfName || 'Unknown'} (${(sibling.guid || siblingGuid).substring(0, 8)}...)`,
        value: sibling.guid || siblingGuid
      })) : [];

    return (
      <div style={{ padding: '20px' }}>
        <div style={{ marginTop: '10px' }}>
          <Label>My Name: {this.props.pcfName}</Label>
        </div>
  
        <div style={{ marginTop: '10px' }}>
          <Label>Handshake Status: {this.props.handshakeComplete ? 'Complete' : 'In Progress...'}</Label>
        </div>
        <div style={{ marginTop: '10px' }}>
          <Label>Connected Siblings: {this.props.siblingsMap?.size || 0}</Label>
          {this.props.siblingsMap && this.props.siblingsMap.size > 0 && (
            <div style={{ marginLeft: '20px', marginTop: '5px' }}>
              {Array.from(this.props.siblingsMap.entries()).map(([siblingGuid, sibling]) => (
                <div key={sibling.guid || siblingGuid} style={{ marginTop: '2px' }} >
                  <Label>
                    • {sibling.pcfName || 'Unknown'}: {(sibling.guid || siblingGuid).substring(0, 8)}... (Functions: {sibling.funcs?.join(', ') || 'None'})
                  </Label>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ marginTop: '10px' }}>
          <Label>Filtering by Session ID: {targetSessionId}</Label>
        </div>
        <div style={{ marginTop: '10px' }}>
          <Label>Column Mapping:</Label>
          <div style={{ marginLeft: '20px', marginTop: '5px' }}>
            <Label>• Target: {targetColumnName} → {actualTargetColumn}</Label>
            <br />
            <Label>• Message: {messageColumnName} → {actualMessageColumn}</Label>
            <br />
          </div>
        </div>

        {/* Function Calling Interface */}
        <div style={{ marginTop: '30px', padding: '20px', border: '1px solid #ccc', borderRadius: '8px' }}>
          <h3>Call Function on Sibling</h3>
          
          <Field label="Select Target Sibling:" style={{ marginTop: '10px' }}>
            <Dropdown
              placeholder="Choose a sibling to call function on..."
              value={this.state.selectedSiblingGuid}
              selectedOptions={this.state.selectedSiblingGuid ? [this.state.selectedSiblingGuid] : []}
              onOptionSelect={this.handleSiblingSelection}
              disabled={siblingOptions.length === 0}
              style={{ 
                backgroundColor: 'white', 
                border: '1px solid #ccc',
                borderRadius: '4px',
                minHeight: '32px'
              }}
            >
              {siblingOptions.map((option) => (
                <Option key={option.key} value={option.value}>
                  {option.text}
                </Option>
              ))}
            </Dropdown>
          </Field>

          {this.state.selectedSiblingGuid && (
            <Field label="Select Function:" style={{ marginTop: '15px' }}>
              <Dropdown
                placeholder="Choose a function to call..."
                value={this.state.selectedFunctionName}
                selectedOptions={this.state.selectedFunctionName ? [this.state.selectedFunctionName] : []}
                onOptionSelect={this.handleFunctionSelection}
                style={{ 
                  backgroundColor: 'white', 
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  minHeight: '32px'
                }}
              >
                {this.getAvailableFunctions().map((func) => (
                  <Option key={func} value={func}>
                    {func}
                  </Option>
                ))}
              </Dropdown>
            </Field>
          )}

          <Field label="Function Arguments (JSON):" style={{ marginTop: '15px' }}>
            <Input
              value={this.state.functionArgs}
              onChange={this.handleFunctionArgsChange}
              placeholder='Enter arguments as JSON or leave empty for null. Examples: {"param1": "value1"}, [1,2,3], "text", 42'
              disabled={this.state.sendingMessage}
              style={{ 
                backgroundColor: 'white', 
                border: '1px solid #ccc',
                borderRadius: '4px',
                padding: '8px',
                minHeight: '32px'
              }}
            />
          </Field>

          <div style={{ marginTop: '15px' }}>
            <Button
              appearance="primary"
              disabled={!this.state.selectedSiblingGuid || !this.state.selectedFunctionName || this.state.sendingMessage || siblingOptions.length === 0}
              onClick={this.handleCallFunction}
              style={{
                minHeight: '36px',
                padding: '8px 16px',
                fontSize: '14px',
                fontWeight: 'bold'
              }}
            >
              {this.state.sendingMessage ? 'Calling...' : 'Call Function'}
            </Button>
          </div>

          {this.state.lastSentMessage && (
            <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#e8f5e8', borderRadius: '4px' }}>
              <Label>Last action: {this.state.lastSentMessage}</Label>
            </div>
          )}

          {siblingOptions.length === 0 && (
            <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#fff3cd', borderRadius: '4px' }}>
              <Label>No siblings connected. Wait for handshake to complete or add more control instances.</Label>
            </div>
          )}
        </div>

        {/* Received Messages Display */}
        <div style={{ marginTop: '30px', padding: '20px', border: '1px solid #ccc', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
            <h3>Received Messages</h3>
            {this.state.receivedMessages.length > 0 && (
              <Button 
                size="small" 
                appearance="secondary"
                onClick={this.clearReceivedMessages}
              >
                Clear Messages
              </Button>
            )}
          </div>
          
          {this.state.receivedMessages.length === 0 ? (
            <div style={{ padding: '10px', backgroundColor: '#f8f9fa', borderRadius: '4px' }}>
              <Label>No messages received yet.</Label>
            </div>
          ) : (
            <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
              {this.state.receivedMessages.map((message, index) => (
                <div key={index} style={{ 
                  marginBottom: '10px', 
                  padding: '10px', 
                  backgroundColor: '#e3f2fd', 
                  borderRadius: '4px',
                  border: '1px solid #bbdefb'
                }}>
                  <div style={{ marginBottom: '5px' }}>
                    <Label style={{ fontWeight: 'bold' }}>From:...</Label>
                    <Label style={{ marginLeft: '10px', fontSize: '12px', color: '#666' }}>
                      {new Date(message.timestamp).toLocaleString()}
                    </Label>
                  </div>
                  <div style={{ marginBottom: '5px' }}>
                    <Label>Action: {message.action}</Label>
                  </div>
                  <div style={{ backgroundColor: 'white', padding: '8px', borderRadius: '3px' }}>
                    <Label>Data: {JSON.stringify(message.data, null, 2)}</Label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        
      </div>
    );
  }
}
