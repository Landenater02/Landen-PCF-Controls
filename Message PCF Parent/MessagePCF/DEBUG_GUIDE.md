# Debug Guide for PCF Message System

## Common Issues and Solutions

### Issue 1: Canvas App Not Receiving Siblings Output

**Symptoms:**
- Canvas Apps can see the schema but `MessageControl.siblings` returns empty or undefined
- No siblings data appears even when other controls are running

**Debug Steps:**

1. **Check Browser Console:**
```javascript
// Open browser dev tools and look for these logs:
"Control initialized with empty siblings output"
"getOutputs called: returning X siblings"
"Siblings data being returned: [...]"
"Framework notified of output changes"
```

2. **Verify Control Initialization:**
```javascript
// Should see this sequence:
"PCF Control init() called"
"Initializing PCF Control with full context..."
"Control initialized with empty siblings output"
"Starting handshake process..." OR "No dataset available for handshake"
```

3. **Force Output Refresh in Canvas:**
```powerfx
// In Canvas App, try refreshing the control
Refresh(MessageControl);

// Check if siblings property exists
IsBlank(MessageControl.siblings)
```

### Issue 2: Handshake Process Broken

**Symptoms:**
- One or more controls not discovering each other
- Siblings count remains 0 even with multiple controls running
- Handshake errors in console

**Debug Steps:**

1. **Check Handshake Logs:**
```javascript
// Look for these log patterns:
"Handshake data: {isCanvas: ..., guid: ..., pcfName: ..., funcs: [...]}"
"Handshake message sent successfully: [record-id]"
"Processing handshake from [control-name] ([guid])"
"Found new sibling: [control-name]"
```

2. **Verify Functions Parameter:**
```javascript
// Check if functions parameter is properly set
// Should see: "Functions parameter is not set, using default functions"
// OR: "Handshake data: {...}"
```

3. **Check Dataset Access:**
```javascript
// Should see one of:
"Handshake message sent and continuous polling started"
"Skipping handshake - no dataset available or in design mode"
```

### Issue 3: Output Data Not Updating

**Symptoms:**
- Controls discover each other but Canvas App doesn't get updated data
- Siblings count stays the same even when new controls are added

**Debug Steps:**

1. **Verify Output Notifications:**
```javascript
// Should see these logs when siblings change:
"Siblings output updated: X total siblings"
"Current siblings data: [array-of-siblings]"
"Framework notified of output changes"
```

2. **Check getOutputs Calls:**
```javascript
// Should see frequent calls:
"getOutputs called: returning X siblings, executeFunction: undefined"
"Complete outputs object: {executeFunction: ..., functionArgs: ..., siblings: [...]}"
```

3. **Manual Output Refresh:**
```javascript
// Call this method in browser console to force refresh:
// Find the control instance and call:
controlInstance.forceInitializeOutputs();
```

## Quick Fixes

### Fix 1: Reset Outputs
If Canvas App stops receiving outputs, try:
```javascript
// In browser console, find the PCF control instance and run:
controlInstance.updateSiblingsOutput();
controlInstance.forceInitializeOutputs();
```

### Fix 2: Restart Handshake
If handshake is broken:
```javascript
// In browser console:
controlInstance.sendHandshakeMessage();
```

### Fix 3: Clear and Rebuild
If all else fails:
```javascript
// Clear siblings and reinitialize:
controlInstance.siblingsMap.clear();
controlInstance.updateSiblingsOutput();
// Refresh the page to restart handshake process
```

## Canvas App Debugging

### Check Schema Recognition
```powerfx
// Verify Canvas can see the schema
IsEmpty(MessageControl.siblings) // Should be false if schema is working
CountRows(MessageControl.siblings) // Should return number, not error
```

### Test Output Access
```powerfx
// Try accessing individual properties
First(MessageControl.siblings).guid
First(MessageControl.siblings).pcfName
First(MessageControl.siblings).funcs
```

### Force Refresh
```powerfx
// If data seems stale, force refresh
Set(RefreshTrigger, !RefreshTrigger);
Refresh(MessageControl);
```

## Expected Log Sequence

**Successful Startup:**
1. "PCF Control init() called"
2. "Initializing PCF Control with full context..."
3. "Control initialized with empty siblings output"
4. "Starting handshake process..." 
5. "Handshake data: {...}"
6. "Handshake message sent successfully: [id]"
7. "Started continuous message polling"
8. "Handshake initialization complete, outputs initialized"

**Successful Sibling Discovery:**
1. "Polling: Checking X records for messages..."
2. "Processing handshake from [name] ([guid])"
3. "Found new sibling: [name] ([guid]) with functions: [...]"
4. "Total siblings now: X"
5. "Siblings output updated: X total siblings"
6. "Framework notified of output changes"

**Successful Output Access:**
1. "getOutputs called: returning X siblings, executeFunction: undefined"
2. "Siblings data being returned: [array]"
3. "Complete outputs object: {...}"
