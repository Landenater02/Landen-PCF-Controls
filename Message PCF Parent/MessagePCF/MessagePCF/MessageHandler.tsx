/* eslint-disable */
import * as React from 'react';
import { Label, Dropdown, Option, Button, Input, Field, Title1, Subtitle1, Subtitle2, Body1, Body2, Caption1 } from '@fluentui/react-components';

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

  // Get live debug data from props
  private getLiveSiblings = () => {
    if (!this.props.siblingsMap) return [];
    
    return Array.from(this.props.siblingsMap.entries()).map(([siblingGuid, sibling]) => ({
      guid: sibling.guid || siblingGuid,
      pcfName: sibling.pcfName || 'Unknown',
      funcs: sibling.funcs || [],
      isCanvas: sibling.isCanvas
    }));
  };

  private getDebugInfo = () => {
    const { dataset } = this.props;
    return {
      controlInstanceId: this.props.controlInstanceId || 'Not set',
      sessionId: this.props.sessionId || 'Not set',
      handshakeComplete: this.props.handshakeComplete || false,
      datasetRecordCount: dataset?.sortedRecordIds?.length || 0,
      targetColumnName: this.props.targetColumnName || 'target',
      messageColumnName: this.props.messageColumnName || 'message',
      siblingsCount: this.props.siblingsMap?.size || 0,
      receivedMessagesCount: this.state.receivedMessages.length
    };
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

  public render(): React.ReactNode {
    // Display live debug data instead of static sample data
    const liveSiblings = this.getLiveSiblings();
    const debugInfo = this.getDebugInfo();

    return (
      <div style={{ padding: '20px', fontFamily: 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif' }}>
        <Title1 style={{ marginBottom: '20px', color: '#0078d4' }}>
          PCF Message System - Debug View
        </Title1>

        <div style={{ marginBottom: '20px', padding: '10px', backgroundColor: '#f3f2f1', borderRadius: '5px' }}>
          <Subtitle2 style={{ color: '#106ebe', marginBottom: '10px' }}>
            Debug Information
          </Subtitle2>
          <Body1><strong>Control Instance ID:</strong> {debugInfo.controlInstanceId}</Body1>
          <Body1><strong>PCF Name:</strong> {this.props.pcfName || 'Not set'}</Body1>
          <Body1><strong>Session ID:</strong> {debugInfo.sessionId}</Body1>
          <Body1><strong>Handshake Complete:</strong> {debugInfo.handshakeComplete ? 'Yes' : 'No'}</Body1>
          <Body1><strong>Dataset Records:</strong> {debugInfo.datasetRecordCount}</Body1>
          <Body1><strong>Column Mapping:</strong> Target={debugInfo.targetColumnName}, Message={debugInfo.messageColumnName}</Body1>
          <Body1><strong>Connected Siblings:</strong> {debugInfo.siblingsCount}</Body1>
          <Body1><strong>Received Messages:</strong> {debugInfo.receivedMessagesCount}</Body1>
          <Body1><strong>Mode:</strong> External Input Control (PowerFX/JavaScript driven)</Body1>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          {/* Live Siblings */}
          <div>
            <Subtitle1 style={{ color: '#0078d4', marginBottom: '15px' }}>
              Live Registered Siblings ({liveSiblings.length})
            </Subtitle1>
            <div style={{ border: '1px solid #d1d1d1', borderRadius: '5px', maxHeight: '300px', overflowY: 'auto' }}>
              {liveSiblings.length === 0 ? (
                <div style={{ padding: '12px', color: '#605e5c', fontStyle: 'italic' }}>
                  No siblings registered yet. Waiting for handshake completion...
                </div>
              ) : (
                liveSiblings.map((sibling, index) => (
                  <div key={index} style={{ 
                    padding: '12px', 
                    borderBottom: index < liveSiblings.length - 1 ? '1px solid #edebe9' : 'none',
                    backgroundColor: index % 2 === 0 ? '#ffffff' : '#faf9f8'
                  }}>
                    <Body1 style={{ color: '#323130', fontWeight: 'bold' }}>{sibling.pcfName}</Body1>
                    <Caption1 style={{ color: '#605e5c', display: 'block', marginTop: '4px' }}>
                      GUID: {sibling.guid}
                    </Caption1>
                    <Caption1 style={{ color: '#605e5c', display: 'block' }}>
                      Platform: {sibling.isCanvas === true ? 'Canvas App' : sibling.isCanvas === false ? 'Model-driven' : 'Unknown'}
                    </Caption1>
                    <Caption1 style={{ color: '#605e5c', display: 'block' }}>
                      Functions: {sibling.funcs.length > 0 ? sibling.funcs.join(', ') : 'None'}
                    </Caption1>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Live Received Messages */}
          <div>
            <Subtitle1 style={{ color: '#0078d4', marginBottom: '15px' }}>
              Live Received Messages ({this.state.receivedMessages.length})
            </Subtitle1>
            <div style={{ border: '1px solid #d1d1d1', borderRadius: '5px', maxHeight: '300px', overflowY: 'auto' }}>
              {this.state.receivedMessages.length === 0 ? (
                <div style={{ padding: '12px', color: '#605e5c', fontStyle: 'italic' }}>
                  No messages received yet. Try sending a function call or message from another control instance.
                </div>
              ) : (
                this.state.receivedMessages.map((message, index) => (
                  <div key={index} style={{ 
                    padding: '12px', 
                    borderBottom: index < this.state.receivedMessages.length - 1 ? '1px solid #edebe9' : 'none',
                    backgroundColor: index % 2 === 0 ? '#ffffff' : '#faf9f8'
                  }}>
                    <Body1 style={{ color: '#323130', fontWeight: 'bold' }}>
                      {message.action === 'functionCall' ? 'Function Call' : message.action}
                    </Body1>
                    <Caption1 style={{ color: '#605e5c', display: 'block', marginTop: '4px' }}>
                      From: {message.fromGuid}
                    </Caption1>
                    <Caption1 style={{ color: '#605e5c', display: 'block' }}>
                      Time: {new Date(message.timestamp).toLocaleString()}
                    </Caption1>
                    <Caption1 style={{ color: '#605e5c', display: 'block' }}>
                      Record ID: {message.id}
                    </Caption1>
                    <Body2 style={{ marginTop: '8px', padding: '8px', backgroundColor: '#f3f2f1', borderRadius: '3px' }}>
                      {JSON.stringify(message.data, null, 2)}
                    </Body2>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div style={{ marginTop: '20px', padding: '15px', backgroundColor: '#e1f5fe', borderRadius: '5px', border: '1px solid #0078d4' }}>
          <Subtitle2 style={{ color: '#106ebe', marginBottom: '10px' }}>
            External Control Usage
          </Subtitle2>
          <Body1 style={{ marginBottom: '8px' }}>
            <strong>Canvas Apps (PowerFX):</strong> Use Set() to update triggerSend, targetSiblingGuid, functionToCall, and functionArguments
          </Body1>
          <Body1 style={{ marginBottom: '8px' }}>
            <strong>Model-driven Apps (JavaScript):</strong> Use Xrm.Page.getControl() to set input parameters
          </Body1>
          <Body1 style={{ marginBottom: '8px' }}>
            <strong>Function Trigger:</strong> Change triggerSend value to trigger function calls or messages
          </Body1>
          <Body1 style={{ marginBottom: '8px' }}>
            <strong>Debug Mode:</strong> This UI shows live data from the control for debugging purposes
          </Body1>
        </div>

        {/* Dataset Debug Information */}
        {this.props.dataset && (
          <div style={{ marginTop: '20px', padding: '15px', backgroundColor: '#fff3cd', borderRadius: '5px', border: '1px solid #856404' }}>
            <Subtitle2 style={{ color: '#856404', marginBottom: '10px' }}>
              Dataset Debug Info
            </Subtitle2>
            <Body1><strong>Total Records:</strong> {this.props.dataset.sortedRecordIds?.length || 0}</Body1>
            <Body1><strong>Column Count:</strong> {this.props.dataset.columns?.length || 0}</Body1>
            <Body1><strong>Available Columns:</strong> {this.props.dataset.columns?.map(col => col.name).join(', ') || 'None'}</Body1>
            {this.props.dataset.sortedRecordIds && this.props.dataset.sortedRecordIds.length > 0 && (
              <details style={{ marginTop: '10px' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Recent Records (Last 5)</summary>
                <div style={{ marginTop: '10px', maxHeight: '200px', overflowY: 'auto', backgroundColor: '#ffffff', padding: '10px', borderRadius: '3px' }}>
                  {this.props.dataset.sortedRecordIds.slice(-5).map((recordId) => {
                    const record = this.props.dataset!.records[recordId];
                    return (
                      <div key={recordId} style={{ marginBottom: '10px', padding: '8px', backgroundColor: '#f8f9fa', borderRadius: '3px' }}>
                        <Caption1><strong>Record ID:</strong> {recordId}</Caption1>
                        <Body2 style={{ marginTop: '4px', fontSize: '12px', fontFamily: 'monospace' }}>
                          {JSON.stringify(record.getFormattedValue ? 
                            Object.fromEntries(this.props.dataset!.columns.map(col => [col.name, record.getFormattedValue(col.name)])) :
                            'Record data not available', null, 2)}
                        </Body2>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
          </div>
        )}

        {/* Clear button for received messages (if any real ones exist) */}
        {this.state.receivedMessages.length > 0 && (
          <div style={{ marginTop: '20px' }}>
            <Button appearance="secondary" onClick={this.clearReceivedMessages}>
              Clear Received Messages ({this.state.receivedMessages.length})
            </Button>
          </div>
        )}
      </div>
    );
  }
}
