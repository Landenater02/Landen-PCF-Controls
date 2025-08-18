# Message Method Implementation Guide

## Overview

The PCF control now supports two messaging methods for inter-control communication:

1. **Dataverse** (Original) - Uses Dataverse records for messaging
2. **window.postMessage** (New) - Uses JavaScript window messaging for same-page communication

## Configuration

### Manifest Property

The `messageMethod` enum property in `ControlManifest.Input.xml` allows switching between methods:

```xml
<property name="messageMethod" display-name-key="messageMethod" 
          description-key="Method of message to send" of-type="Enum" 
          usage="input" required="false" default-value="dataverse">
  <value name="Dataverse" display-name-key="Dataverse">dataverse</value>
  <value name="WindowPostMessage" display-name-key="WindowPostMessage">window.postMessage</value>
</property>
```

### Canvas App Configuration

In Canvas apps, set the `messageMethod` property:
- **"dataverse"** - Uses Dataverse records (requires dataset binding)
- **"window.postMessage"** - Uses JavaScript messaging (no dataset required)

## Architecture Changes

### DatasetService Abstraction

All messaging logic is now abstracted in `DatasetService`:

```typescript
// Unified message sending
await datasetService.sendMessage(messageData);

// Unified message polling  
const messages = await datasetService.pollForMessages(sessionId);

// Unified message deletion
await datasetService.deleteMessage(messageId);
```

### Message Data Interface

```typescript
interface IMessageData {
    targetColumnName: string;
    messageColumnName: string;
    targetData: string;      // JSON string
    messageData: string;     // JSON string
    sessionId?: string;
    fromGuid?: string;
    action?: string;
}
```

## Method Comparison

| Feature | Dataverse | window.postMessage |
|---------|-----------|-------------------|
| **Requires Dataset** | ✅ Yes | ❌ No |
| **Cross-Page Communication** | ✅ Yes | ❌ No |
| **Same-Page Performance** | ⚠️ Slower | ✅ Fast |
| **Message Persistence** | ✅ Persistent | ❌ Temporary |
| **Canvas App Support** | ✅ Full | ✅ Enhanced |
| **Model-Driven Support** | ✅ Full | ✅ Full |

## Implementation Details

### Dataverse Method (Original)

1. **Sending**: Creates records in configured Dataverse entity
2. **Receiving**: Polls dataset for new records matching session
3. **Cleanup**: Deletes processed records after timeout
4. **Storage**: Persists in Dataverse database

### window.postMessage Method (New)

1. **Sending**: Posts JavaScript messages to window/frames
2. **Receiving**: Listens for window message events
3. **Cleanup**: Messages removed when polled/processed
4. **Storage**: Temporary in-memory queue

### Message Flow

```
Control A                    DatasetService                    Control B
    │                             │                             │
    │ 1. sendMessage()            │                             │
    │─────────────────────────────▶│                             │
    │                             │ 2a. Dataverse.createRecord  │
    │                             │    OR                       │
    │                             │ 2b. window.postMessage      │
    │                             │─────────────────────────────▶│
    │                             │                             │ 3. pollForMessages()
    │                             │◀─────────────────────────────│
    │                             │ 4. Return messages          │
    │                             │─────────────────────────────▶│
```

## Benefits of Abstraction

### For Developers
- **Single API**: Same method calls regardless of transport
- **Easy Switching**: Change property value to switch methods
- **Reduced Complexity**: Transport details hidden in DatasetService

### For End Users
- **Canvas Apps**: Can work without dataset binding using window.postMessage
- **Performance**: Choose optimal method for use case
- **Flexibility**: Mix methods in same solution if needed

## Usage Examples

### Canvas App (No Dataset)
```typescript
// Set messageMethod to "window.postMessage"
// Controls communicate within same Canvas app page
// No dataset binding required
```

### Model-Driven App (With Dataset)
```typescript
// Set messageMethod to "dataverse" 
// Controls communicate across different forms/pages
// Requires dataset binding to message entity
```

### Hybrid Scenario
```typescript
// Some controls use "dataverse" for persistence
// Other controls use "window.postMessage" for speed
// Both can coexist in same solution
```

## Migration Path

### Existing Implementations
- **No Changes Required**: Default method is "dataverse" 
- **Backward Compatible**: All existing functionality preserved
- **Opt-in Enhancement**: window.postMessage available when needed

### New Implementations
- **Canvas Apps**: Consider window.postMessage for better UX
- **Cross-Page Scenarios**: Use Dataverse for persistence
- **Performance Critical**: Use window.postMessage

## Technical Notes

### window.postMessage Considerations
- **Security**: Uses `'*'` origin for compatibility
- **Scope**: Limited to same browser tab/window
- **Memory**: Messages cleared after processing
- **Debugging**: Available in `window._pcfWindowMessages`

### Dataverse Considerations  
- **Permissions**: Requires read/write access to message entity
- **Performance**: Network latency for polling
- **Persistence**: Messages stored until manually deleted
- **Scalability**: Limited by Dataverse API limits

## Troubleshooting

### window.postMessage Issues
```javascript
// Check message queue
console.log(window._pcfWindowMessages);

// Verify listener setup
// Should see "Window message listener setup" in console
```

### Dataverse Issues
```javascript
// Check dataset availability
console.log(datasetService.isDatasetAvailable());

// Verify entity permissions
// Check Dataverse logs for access errors
```

## Testing

### Browser Console Testing
```javascript
// Access PCF instance
var pcf = window._debugPCFInstances[0];

// Check message method
console.log(pcf.context.parameters.messageMethod?.raw);

// Test message sending
pcf.addTestSibling(); // Adds test data to verify communication
```
