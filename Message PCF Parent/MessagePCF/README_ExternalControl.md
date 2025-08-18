# PCF Message System - External Input Control

## Overview

This PCF control now operates as an **external input-driven control**, allowing PowerFX (Canvas Apps) and JavaScript (Model-driven Apps) to trigger function calls and messages between control instances without relying on the React UI interface.

## Key Features

- **External Input Triggering**: Control functions via input parameters instead of UI interactions
- **Cross-Platform Compatibility**: Works with both Canvas Apps and Model-driven Apps
- **PowerFX Integration**: Use Set() functions in Canvas Apps to trigger actions
- **JavaScript Integration**: Use Xrm.Page APIs in Model-driven Apps
- **Sample Data Display**: React UI shows sample data for demonstration purposes
- **Real-time Monitoring**: Background polling for messages and handshakes continues

## Output Parameters

The control provides these output parameters that can be accessed by Canvas Apps or Model-driven Apps:

| Parameter | Type | Description |
|-----------|------|-------------|
| `siblings` | Array | Live array of connected sibling controls with their details |
| `executeFunction` | Text | Name of function to execute when called by another control |
| `functionArgs` | Object | Arguments passed when function is called by another control |

### Siblings Output

The `siblings` output is a properly typed object array that automatically updates whenever new controls register or disconnect. The control follows Microsoft's object output pattern with schema dependency for optimal Canvas App compatibility.

**Canvas Apps Access:**
```powerfx
// Get all connected siblings (strongly typed in Canvas Apps)
Set(ConnectedSiblings, MessageControl.siblings);

// Check sibling count
Set(SiblingCount, CountRows(MessageControl.siblings));

// Filter siblings by platform
Set(CanvasSiblings, Filter(MessageControl.siblings, isCanvas = true));
Set(ModelDrivenSiblings, Filter(MessageControl.siblings, isCanvas = false));

// Get specific sibling by name
Set(TargetSibling, First(Filter(MessageControl.siblings, pcfName = "canvas-instance1")));

// Access sibling functions (array of strings)
Set(TargetSiblingFunctions, TargetSibling.funcs);
```

**Model-driven Apps Access:**
```javascript
// Get control reference and access siblings
var messageControl = Xrm.Page.getControl("your_control_name");
var siblings = messageControl.getAttribute("siblings").getValue();

// Check sibling count
var siblingCount = siblings ? siblings.length : 0;

// Find specific sibling
var targetSibling = siblings.find(s => s.pcfName === "canvas-instance1");

// Access functions array
var availableFunctions = targetSibling ? targetSibling.funcs : [];
```

**Sibling Object Structure (with JSON Schema):**
```json
{
  "isCanvas": true,
  "guid": "abc123-def456-ghi789",
  "pcfName": "canvas-instance1", 
  "funcs": ["updateField", "refreshData", "showNotification"]
}
```

**Schema Benefits:**
- ✅ **Strong Typing**: Canvas Apps get full IntelliSense and type checking
- ✅ **Automatic Validation**: PCF Framework validates data structure
- ✅ **Performance**: Optimized object handling by the platform
- ✅ **Compatibility**: Follows Microsoft's recommended object output pattern

## Input Parameters

The control now accepts these input parameters for external control:

| Parameter | Type | Description |
|-----------|------|-------------|
| `triggerSend` | Text | Change this value to trigger function calls or messages |
| `targetSiblingGuid` | Text | GUID of the target control instance |
| `functionToCall` | Text | Name of the function to call on the target |
| `functionArguments` | Text | JSON string of arguments to pass to the function |

## Usage Examples

### Canvas Apps (PowerFX)

```powerfx
// To call a function on another control instance
Set(TriggerValue, Text(Now())); // Change trigger to current timestamp
Set(TargetGuid, "abc123-def456-ghi789");
Set(FunctionName, "updateField");
Set(FunctionArgs, "{""fieldName"": ""amount"", ""value"": 100}");
```

```powerfx
// To send a notification message
Set(TriggerValue, Text(Now()));
Set(TargetGuid, "abc123-def456-ghi789");
Set(FunctionName, "showNotification");
Set(FunctionArgs, "{""message"": ""Record updated successfully"", ""type"": ""success""}");
```

### Model-driven Apps (JavaScript)

```javascript
// Get the control reference
var messageControl = Xrm.Page.getControl("your_control_name");

// To call a function on another control instance
messageControl.getAttribute("triggerSend").setValue(new Date().getTime().toString());
messageControl.getAttribute("targetSiblingGuid").setValue("abc123-def456-ghi789");
messageControl.getAttribute("functionToCall").setValue("updateField");
messageControl.getAttribute("functionArguments").setValue('{"fieldName": "amount", "value": 100}');
```

## Function Arguments Format

Function arguments should be passed as JSON strings. Examples:

```json
// Object arguments
{"fieldName": "amount", "value": 100, "currency": "USD"}

// Array arguments
[1, 2, 3, 4, 5]

// Simple value arguments
"simpleTextValue"
42
true

// Null arguments (empty string or null)
""
```

## How It Works

1. **Input Monitoring**: The control monitors the `triggerSend` parameter for changes
2. **Change Detection**: When `triggerSend` value changes, it triggers the action handler
3. **Parameter Processing**: Reads `targetSiblingGuid`, `functionToCall`, and `functionArguments`
4. **Action Execution**: 
   - If `functionToCall` is specified: Calls the function on the target sibling
   - Otherwise: Sends a general message to the target sibling
5. **Background Processing**: Message delivery and handshake management continues automatically

## Control Registration

Controls automatically register themselves and discover siblings through the dataset handshake system. Each control instance:

- Generates a unique GUID on initialization
- Registers available functions in the dataset
- Polls for messages and handshake updates
- Maintains a live map of connected siblings

## Available Functions

Common functions that controls can expose:

- `updateField(args)` - Update a specific field value
- `refreshData()` - Refresh the control's data source
- `showNotification(message, type)` - Display a notification
- `validateData(criteria)` - Validate data against criteria
- `saveRecord(data)` - Save record data
- `calculateTotals()` - Perform calculations

## Sample Data Display

The React UI now displays **live debug data** for development and troubleshooting:

- **Debug Information**: Shows live control state, handshake status, dataset record count, column mappings
- **Live Siblings**: Displays actual registered controls with their GUIDs, functions, and platform type (Canvas/Model-driven)
- **Live Messages**: Shows real received messages with timestamps, source GUIDs, and data payload
- **Dataset Debug**: Expandable section showing dataset structure, columns, and recent record samples
- **Usage Instructions**: Provides PowerFX and JavaScript examples for external control

## Benefits of External Input Control

1. **Decoupled Architecture**: UI is separate from functional logic
2. **Platform Flexibility**: Works seamlessly across Canvas and Model-driven Apps
3. **Developer Friendly**: Use familiar PowerFX or JavaScript instead of React UI
4. **Automated Processing**: Background systems handle message delivery and cleanup
5. **Scalable**: Can easily integrate with complex business logic and workflows
6. **Debug Visibility**: Live debug UI shows real-time control state and message flow

## Troubleshooting

### Debug Information
- Use the React UI debug view to see live control state
- Check handshake completion status and sibling registration
- Monitor dataset record count and column mappings
- Review received messages and their data payload
- Inspect dataset structure and recent records

### Canvas Apps
- Ensure `triggerSend` value actually changes (use timestamp or counter)
- Verify target GUID exists in the siblings list
- Check function arguments are valid JSON

### Model-driven Apps
- Use browser developer tools to verify parameter values are set
- Check Xrm.Page.getControl() returns the correct control reference
- Ensure the control is loaded before setting parameters

### General
- Monitor browser console for error messages
- Verify the target control instance is running and registered
- Check dataset permissions and entity access
