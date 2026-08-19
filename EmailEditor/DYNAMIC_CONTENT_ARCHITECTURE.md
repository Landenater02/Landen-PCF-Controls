# Dynamic content architecture

## Decision

The editor uses a Power Automate-style separation between the authoring model and the runtime value:

```text
structured dynamicToken node
        -> {{dts_stable_key}}
        -> explicit Power Automate resolver
        -> final validated email HTML
```

The blue pill is an editing projection. It is never stored as presentation HTML and it is never used as the runtime contract. The bound multiline field continues to contain send-ready HTML with literal `{{dts_*}}` markers plus the encoded editor-state comment.

## What Power Automate actually persists

Power Automate's visible dynamic-content chips represent Workflow Definition Language expressions in a cloud flow definition. Expressions use `@...` for a complete JSON value and `@{...}` for string interpolation. For example, the designer can show a friendly field chip while the flow definition contains an expression such as:

```text
@{triggerBody()?['dts_name']}
```

The designer appearance is not an HTML fragment. Microsoft documents the workflow JSON and expression contract in:

- [Work with cloud flows using code](https://learn.microsoft.com/en-us/power-automate/manage-flows-with-code)
- [Workflow Definition Language schema](https://learn.microsoft.com/en-us/azure/logic-apps/workflow-definition-language-schema)
- [Workflow expression functions](https://learn.microsoft.com/en-us/azure/logic-apps/expression-functions-reference)
- [Explore the cloud flows designer](https://learn.microsoft.com/en-us/power-automate/flows-designer)

This control follows the same principle without embedding flow action names in an email template. A template marker is application-owned plain text; a particular solution-aware flow maps that key to its own trigger, action, variable, or connector expression.

## Stored editor node

Rich-text content persists a semantic atom:

```json
{
  "type": "dynamicToken",
  "attrs": {
    "key": "dts_account_name_text",
    "label": "Account Name"
  }
}
```

The rich-text engine declares this node as inline, atomic, selectable, and draggable. The node therefore behaves as one unit: formatting or blurring the editor cannot turn its label into content, and Backspace/Delete removes the entire value. When email HTML is generated, the node serializes directly to:

```text
{{dts_account_name_text}}
```

Changing a display label does not change the stable key. The authoring JSON owns the key; the rendered pill reads the latest label and source path from the dynamic-content catalog.

## Marker contract

New keys use this convention:

```regex
\{\{dts_[a-z0-9_]+\}\}
```

The key is a durable identifier, not a Dataverse logical path and not an executable Power Automate expression. This keeps an Email Communication reusable when the sending flow, trigger table, relationship path, or connector is changed.

Definitions remain stored with the communication and include the label, kind, default value, and source metadata used by the delivery resolver.

## Flow resolver

For a small fixed catalog, a flow can use nested `replace()` expressions:

```text
replace(
  replace(
    outputs('Email_Template'),
    '{{dts_account_name_text}}',
    coalesce(body('Get_Account')?['name'], '')
  ),
  '{{dts_commitment_end_date}}',
  if(
    empty(body('Get_Subscription')?['dts_commitmentenddate']),
    '',
    formatDateTime(
      body('Get_Subscription')?['dts_commitmentenddate'],
      'MMMM d, yyyy'
    )
  )
)
```

For a general catalog, initialize a string variable from the email HTML and iterate a resolved array such as:

```json
[
  { "key": "dts_account_name_text", "value": "Contoso" },
  { "key": "dts_commitment_end_date", "value": "August 31, 2026" }
]
```

Run the loop sequentially. Use this expression in a Compose action, then assign the Compose output back to `RenderedHtml` in a Set variable action:

```text
replace(
  variables('RenderedHtml'),
  concat('{{', item()?['key'], '}}'),
  coalesce(string(item()?['value']), '')
)
```

Power Automate documents `replace()` in the [workflow expression function reference](https://learn.microsoft.com/en-us/azure/logic-apps/expression-functions-reference#replace), and documents sequential variable mutation in [Store and manage values in variables](https://learn.microsoft.com/en-us/power-automate/create-variable-store-values).

## Context and validation

The resolver must respect where a value is used:

- visible text: HTML-encode untrusted values;
- raw HTML: permit only trusted or sanitized markup;
- link or image source: validate allowed schemes/hosts and attribute-encode the value;
- recipient: validate the email address;
- date, number, and currency: format deliberately before replacement.

Before delivery, report or fail when a required value is missing, a URL is invalid, or an unknown `{{dts_*}}` marker remains. `?` safe navigation and `coalesce()` should be used for optional flow values.

## Why Unlayer was replaced

The deployed control pinned an Unlayer editor with design schema 21 while the saved document used schema 26. The browser repeatedly reported `Can't migrate to an older version (26 > 21)`. Converting a raw token back into a visual pill required `loadDesign()`, which replaces the entire iframe document and closes the current toolbar or property pane. Avoiding that reload allowed pills to flatten back to text on blur. External drag/drop also crossed an iframe boundary and could not reliably preserve the caret or choose between HTML and plain-text drag payloads.

The replacement keeps the block canvas and token nodes in the PCF's own DOM. Saving reads the current structured state and never reloads the editor. Legacy Unlayer state is imported into the new block model once; subsequent edits are independent of Unlayer, its hosted script, its project entitlements, and its design-schema migrations.

## Solution portability

The Email Communications table and resolver flows should remain solution-aware. Use connection references for connector bindings and environment variables for environment-specific configuration such as a sender mailbox, service endpoint, locale, or allowed image host. Do not use environment variables for per-message or per-recipient data.

See [Create a cloud flow in a solution](https://learn.microsoft.com/en-us/power-automate/create-flow-solution) and [Create environment variables](https://learn.microsoft.com/en-us/power-automate/environment-variables).
