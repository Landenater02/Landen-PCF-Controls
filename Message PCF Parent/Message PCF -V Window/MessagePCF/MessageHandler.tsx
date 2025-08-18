/* eslint-disable */
import * as React from 'react';
import { Label, Button, Input } from '@fluentui/react-components';
import { utils } from './messagePCF';

export interface IMessageHandlerProps {
  utils: utils;
  isParent: boolean;
  context: ComponentFramework.Context<any>;
}

interface IMessageHandlerState {
  messages: any[];
  newMessage: string;
}

export class MessageHandler extends React.Component<IMessageHandlerProps, IMessageHandlerState> {
  private messageInterval: NodeJS.Timeout | null = null;
  
  constructor(props: IMessageHandlerProps) {
    super(props);
    this.state = {
      messages: [],
      newMessage: ''
    };
  }

  componentDidMount() {
    // Start listening for messages
    
    
    // Set up a periodic check to update messages from utils
    this.messageInterval = setInterval(() => {
      const utilsMessages = this.props.utils.getMessages();
      if (utilsMessages.length !== this.state.messages.length) {
        this.setState({ messages: [...utilsMessages] });
      }
    }, 1000);
  }

  componentWillUnmount() {
    if (this.messageInterval) {
      clearInterval(this.messageInterval);
    }
  }

  private handleSendMessage = () => {
    if (this.state.newMessage.trim()) {
      const message = this.props.utils.buildMessage(this.state.newMessage, this.props.context.parameters.name.raw, "sample target", "message");

      this.props.utils.postMessage(message);
      this.setState({ newMessage: '' });
    }
  };

  private handleClearMessages = () => {
    this.props.utils.clearMessages();
    this.setState({ messages: [] });
  };

  private handleTestMessage = () => {
    const testMessage = {
      text: `Test message from ${this.props.isParent ? 'Parent' : 'Child'} at ${new Date().toLocaleTimeString()}`,
      timestamp: new Date().toISOString(),
      sender: this.props.isParent ? 'Parent Window' : 'Child Window'
    };
    
    this.props.utils.postMessage(testMessage);
  };

  private handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    this.setState({ newMessage: event.target.value });
  };

  private handleKeyPress = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      this.handleSendMessage();
    }
  };

  public render(): React.ReactNode {
    const { isParent } = this.props;
    const { messages, newMessage } = this.state;

    return (
      <div style={{ padding: '20px', maxWidth: '600px', margin: '0 auto' }}>
        <Label size="large" weight="semibold">
          Hello {isParent ? 'Parent Window' : 'Child Window'}
        </Label>
        
        <div style={{ marginTop: '20px', marginBottom: '20px', border: '1px solid #ccc', borderRadius: '8px', padding: '16px' }}>
          <Label weight="semibold" style={{ display: 'block', marginBottom: '10px' }}>
            Messages ({messages.length})
          </Label>
          
          <div style={{ height: '300px', overflowY: 'auto', border: '1px solid #ddd', padding: '10px', marginBottom: '10px', backgroundColor: '#fafafa' }}>
            {messages.length === 0 ? (
              <Label>No messages yet...</Label>
            ) : (
              messages.map((msg, index) => (
                <div key={index} style={{ marginBottom: '10px', padding: '8px', backgroundColor: '#fff', borderRadius: '4px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>
                    {msg.sender || 'Unknown'} - {new Date(msg.timestamp || Date.now()).toLocaleTimeString()}
                  </div>
                  <div>{msg.text || JSON.stringify(msg)}</div>
                </div>
              ))
            )}
          </div>
          
          <div style={{ display: 'flex', gap: '10px' }}>
            <Input
              value={newMessage}
              onChange={this.handleInputChange}
              onKeyPress={this.handleKeyPress}
              placeholder="Type your message here..."
              style={{ flex: 1 }}
            />
            <Button 
              appearance="primary" 
              onClick={this.handleSendMessage}
              disabled={!newMessage.trim()}
            >
              Send
            </Button>
            <Button 
              appearance="secondary" 
              onClick={this.handleTestMessage}
            >
              Test
            </Button>
            <Button 
              appearance="subtle" 
              onClick={this.handleClearMessages}
              disabled={messages.length === 0}
            >
              Clear
            </Button>
          </div>
        </div>
        
        <div style={{ fontSize: '12px', color: '#666', padding: '8px', backgroundColor: '#f0f0f0', borderRadius: '4px' }}>
          <strong>Window Type:</strong> {isParent ? 'Parent (Top-level)' : 'Child (Inside Frame)'}
        </div>
      </div>
    );
  }
}
