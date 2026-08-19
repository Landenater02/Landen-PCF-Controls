# Email Studio PCF

This source contains the guided Dynamic Email Editor used by the model-driven Email Studio app.

## End-user flow

1. **Start** — choose the Dataverse record type and whether the email begins when a row is created or updated.
2. **Compose** — enter recipients and subject, build the body with the local block canvas, and add reusable values from Personalize.
3. **Test** — choose a sample trigger row and one test address. The current structured design is saved before the test request is queued.

The UI hides runtime token syntax, logical names, OData paths, and JSON from ordinary authors.

## Email body editor

The PCF owns its editing DOM. Rows can contain one, two, or three columns, and the available blocks are Paragraph, Heading, Button, Image, Divider, Spacer, and Raw HTML.

Paragraph, Heading, and Button content use a headless Tiptap editor. A personalized value is an inline, atomic, draggable `dynamicToken` node. It displays with the `landen-inline-dynamic-pill` treatment shared by Send to, Cc, Bcc, and Subject; it deletes in one keystroke and cannot flatten to its token string on blur.

Raw HTML, image source/alt/link, and button link fields use the same atomic-input semantics. All surfaces serialize a value to the exact `{{dts_*}}` marker. Token drag/drop stays in the PCF DOM and uses the actual caret or column target.

Saved Unlayer JSON is supported only as an import format. It is migrated once to the versioned `landen-block-email` model. The current editor performs no Unlayer calls, iframe reloads, or external editor-service requests.

## Dynamic content

Configured values can represent:

- a field on the trigger record or a related record;
- an image from a Dataverse image column, URL, data URI, or Base64-backed text column;
- conditional text;
- a value aggregated from related records;
- any other value a delivery flow can resolve.

The source metadata documents a future flow mapping; it does not bind the control to that entity or relationship.

## Persistence and delivery

`emailBodyModel.ts` owns the versioned rows, columns, blocks, rich-text JSON, legacy import, and deterministic responsive HTML renderer. `emailDocument.ts` appends the encoded state comment to send-ready HTML in the bound multiline column.

The authoring pill never enters output HTML. Delivery still receives literal markers such as:

```html
<p>Hello {{dts_account_name_text}}</p>
```

A Power Automate resolver maps those stable keys to trigger/action/connector values before sending. See [../DYNAMIC_CONTENT_ARCHITECTURE.md](../DYNAMIC_CONTENT_ARCHITECTURE.md).

## Test send

The PCF creates a `dts_emailtestsendrequest` record after saving the latest editor state. The trigger plug-in resolves dynamic content against the selected sample record and creates a test `dts_emaildispatch`. The delivery flow sends only to the explicit test address; Cc and Bcc are suppressed and delivery is forced to Send.

## Model-driven app integration

The manifest declares the required PCF `WebAPI` feature and optional `entityId` and `entityName` inputs. Bind them to the current record primary ID and logical table name. A page-context fallback remains for forms that have not added those bindings.

The current user ID comes from `context.userSettings.userId` and is used only to prefill the test recipient where available.

## Runtime components

The corresponding deployment can include:

- `dts_emailcommunication`;
- `dts_emaildispatch`;
- `dts_emailtestsendrequest`;
- a shared Outlook render/send child flow;
- an Email Dispatch queue-processing parent flow;
- a generic reusable parent flow;
- the `EmailTriggerDispatcher` plug-in.

For test send, register the plug-in synchronously on Create/PostOperation for `dts_emailtestsendrequest`. Existing production trigger registrations remain asynchronous PostOperation Create/Update registrations.

## Authoring UX refresh

The email body authoring surface uses a roomier three-pane layout, clearer selection/drag controls, grouped rich-text tools, larger inspector inputs, consistent compact corner radii, and baseline-aligned personalized-value tokens. These are authoring-only presentation changes; the structured design model, HTML renderer, token serialization, and `{{dts_*}}` delivery contract are unchanged.

## Context-aware personalized value sizing

Personalized-value authoring pills now inherit the surrounding font size, font family,
font weight, letter spacing, and line height. This keeps the same dynamic value visually
proportional in heading, paragraph, button, subject, and atomic fields while retaining the
editor-only token highlight. The saved/runtime token contract is unchanged (`{{dts_*}}`).


## UX refinement

The block inspector and Dynamic content share one tabbed right-side authoring rail. Rich text controls fill the selected block width and short paragraphs retain a comfortable editing surface. Saved output is unchanged.

## Focus composer

Rich-text formatting is now presented in a shared horizontal formatting dock above the email canvas instead of being squeezed into the selected email column. The dock is implemented locally from the existing Tiptap editor instance, so no additional editor or UI dependency is introduced. Formatting state stays synchronized with the current ProseMirror selection.

The selected Paragraph block gets a larger transient writing surface, and pointer handling leaves drag-to-highlight gestures inside `contenteditable` entirely to ProseMirror. The email canvas also has an authoring-only zoom control (90–140%, default 115%) so 500–600px delivery layouts can be edited at a more comfortable visual scale. None of these authoring conveniences alter `contentWidth`, the persisted block model, generated delivery HTML, or `{{dts_*}}` serialization.
