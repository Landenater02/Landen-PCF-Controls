# Canvas App Testing Guide - Advanced Debugging

## Canvas App Integration Testing

### 🔍 **ISSUE DEBUGGING: Schema Recognized but Data Empty**

If Canvas recognizes the schema (`isCanvas`, `guid`, `pcfName`, `funcs`) but shows empty data, follow these steps:

#### **Step 1: Browser Console Debugging**

With your Canvas app open, press `F12` and run:

```javascript
// Access the PCF instance directly
var pcfInstance = window._debugPCFInstances[0]; // or [1], [2] for multiple instances

// Check current state
console.log('Siblings map size:', pcfInstance.siblingsMap.size);
console.log('Siblings data array:', pcfInstance._siblingsData);
console.log('Handshake complete:', pcfInstance.handshakeComplete);

// Add test data to verify Canvas connection
pcfInstance.addTestSibling();

// Force output refresh
pcfInstance.forceInitializeOutputs();

// Check again
console.log('After test - siblings data:', pcfInstance._siblingsData);
```

#### **Step 2: Canvas App Test Controls**

Add these to your Canvas app:

**A. Debug Text Label:**
- **Text**: `"Siblings: " & CountRows(MessageControl.siblings) & " | Schema: " & Text(First(MessageControl.siblings).pcfName)`

**B. Test Button:**
```powerfx
// Button OnSelect:
Set(TestTrigger, !TestTrigger);
Refresh(MessageControl);
```

**C. Raw Data Display:**
```powerfx
// Text Input Default:
JSON(MessageControl.siblings, JSONFormat.IndentFour)
```

### 1. **Canvas App Output Testing**

In your Canvas app, add a **Text Input** control with these properties:
- **Name**: `txtSiblingsDebug`
- **Default**: `Text(MessageControl.siblings)`

This will show you the raw siblings data being output by the control.

### 2. **Manual Browser Console Debugging**

With your Canvas app open, press `F12` to open browser console and run these commands:

```javascript
// Access PCF instances
var instances = window._debugPCFInstances;
console.log('Found PCF instances:', instances.length);

// Work with first instance
var pcf = instances[0];

// Check current data
console.log('Current siblings map:', Array.from(pcf.siblingsMap.entries()));
console.log('Current siblings data:', pcf._siblingsData);

// Add test sibling to verify data flow
pcf.addTestSibling();

// Force output refresh
pcf.forceInitializeOutputs();

// Check if Canvas receives the update
console.log('After test - check Canvas app for changes');
```

### 3. **Canvas App Schema Testing**

Add these controls to test if Canvas recognizes the schema:

#### A. **Text Label** for Siblings Count:
- **Text**: `CountRows(MessageControl.siblings)`
- Should show: Number (0 or higher)
- If shows error: Schema not working

#### B. **Gallery** for Siblings Display:
- **Items**: `MessageControl.siblings`
- **Fields**: 
  - `ThisItem.pcfName`
  - `ThisItem.guid`
  - `CountRows(ThisItem.funcs)` (function count)

#### C. **Text Input** for Schema Validation:
- **Default**: `JSON(MessageControl.siblings, JSONFormat.IndentFour)`
- This will show formatted JSON of siblings data

### 4. **Expected Console Log Sequence**

When everything is working correctly, you should see this sequence in the browser console:

```
PCF Control init() called - actual initialization will happen in updateView()
Initializing PCF Control with full context...
Control initialized with empty siblings output
getOutputs called: returning 0 siblings, executeFunction: undefined
Siblings data being returned: []
Complete outputs object: {executeFunction: undefined, functionArgs: {data: null}, siblings: []}
```

**If handshake works:**
```
Starting handshake process...
Handshake data: {isCanvas: true, guid: "...", pcfName: "...", funcs: [...]}
Handshake message sent successfully: [record-id]
Processing handshake from [other-control] ([guid])
Found new sibling: [control-name] ([guid]) with functions: [...]
Siblings output updated: 1 total siblings
Framework notified of output changes
getOutputs called: returning 1 siblings, executeFunction: undefined
```

### 5. **Common Issues & Solutions**

#### Issue: Canvas shows empty array `[]` for siblings
**Solution**: 
1. Check if other controls are running with datasets
2. Run `controlInstance.forceHandshake()` in console
3. Verify all controls have the same dataset entity

#### Issue: Canvas shows error when accessing siblings
**Solution**:
1. Check if `siblingsSchema` input property is configured
2. Verify property dependency in manifest
3. Run `controlInstance.forceInitializeOutputs()` in console

#### Issue: Schema works but no data updates
**Solution**:
1. Add `Refresh(MessageControl)` to a button in Canvas
2. Check console for "Framework notified of output changes"
3. Verify `getOutputs` is being called regularly

### 6. **Canvas App PowerFX Testing**

Test these expressions in Canvas app:

```powerfx
// Basic existence check
IsEmpty(MessageControl.siblings)

// Count check  
CountRows(MessageControl.siblings)

// Data structure check
JSON(MessageControl.siblings)

// Individual property access
If(CountRows(MessageControl.siblings) > 0, 
   First(MessageControl.siblings).pcfName, 
   "No siblings"
)

// Function count per sibling
ForAll(MessageControl.siblings, 
   {Name: pcfName, FunctionCount: CountRows(funcs)}
)
```

### 7. **Force Refresh Methods**

If Canvas app stops receiving updates:

#### Method 1: PowerFX Refresh
```powerfx
Refresh(MessageControl);
```

#### Method 2: Browser Console
```javascript
// Force output refresh
controlInstance.forceInitializeOutputs();

// Force complete re-initialization (if needed)
controlInstance.handshakeStarted = false;
controlInstance.initialized = false;
// Then refresh the Canvas app page
```

#### Method 3: Reset and Restart
```javascript
// Clear all siblings and restart
controlInstance.siblingsMap.clear();
controlInstance.updateSiblingsOutput();
controlInstance.forceHandshake();
```

### 8. **Debugging Canvas App Issues**

If Canvas app shows schema but no data:

1. **Check Console Logs**: Look for "getOutputs called" messages
2. **Verify Output Object**: Ensure `siblings` array is not undefined
3. **Test Manual Refresh**: Use `Refresh(MessageControl)` button
4. **Check Property Dependencies**: Verify manifest has schema→output dependency
5. **Force Output Initialization**: Run `forceInitializeOutputs()` in console

### 9. **Success Indicators**

✅ **Working Correctly When:**
- `CountRows(MessageControl.siblings)` returns a number (0 or higher)
- Console shows "getOutputs called" regularly
- Console shows "Framework notified of output changes" when siblings change
- Gallery bound to `MessageControl.siblings` shows sibling controls
- `JSON(MessageControl.siblings)` shows array structure

❌ **Not Working When:**
- Canvas shows schema errors when accessing `MessageControl.siblings`
- Console shows no "getOutputs called" messages
- `CountRows(MessageControl.siblings)` shows error or blank
- Siblings count never changes despite multiple controls running
