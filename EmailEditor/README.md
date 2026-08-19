# Dynamic Email Editor PCF

This project provides a reusable email-authoring control for a Dataverse **Email Communications** table. The control binds to one Multiple Lines of Text column and stores:

- send-ready responsive email HTML;
- literal flow tokens such as `{{dts_account_name}}`;
- an encoded, non-rendering editor-state comment used to reopen the visual design.

The control is deliberately independent of the table, connector, or trigger that supplies a dynamic value. A solution-aware Power Automate flow resolves each stable token at delivery time.

## Authoring model

The editor is a local block canvas built inside the PCF. It supports rows with one, two, or three columns and Paragraph, Heading, Button, Image, Divider, Spacer, and Raw HTML blocks.

Dynamic values in rich text are semantic inline nodes, not HTML pasted into an editor. They:

- display as the same compact blue pill used by the Send to field;
- remain one non-editable unit while typing or formatting around them;
- delete with one Backspace or Delete press;
- insert at the real caret or drop position;
- always serialize to the unchanged `{{dts_*}}` runtime marker.

Raw HTML, link, and image-source properties use an atomic token input. A dynamic image can be dropped onto an Image block or an empty column. The editor does not load an external iframe or editor service.

Existing saved Unlayer designs are imported once into the local block model. Existing plain HTML is preserved in an editable Raw HTML block.

See [DYNAMIC_CONTENT_ARCHITECTURE.md](./DYNAMIC_CONTENT_ARCHITECTURE.md) for the Power Automate research, persistence contract, migration rationale, and resolver guidance.

## Dynamic-content definitions

Each Email Communication owns a reusable catalog. A definition includes:

- **Display name** — the friendly pill label;
- **Flow token key** — a stable key such as `dts_account_name`;
- **Flow value comes from** — optional authoring documentation, not a Dataverse binding;
- **Default value** — fallback or preview guidance for the resolver;
- **Kind** — text or image, with image metadata where applicable.

Example seed input:

```json
[
  {
    "displayName": "Account Name",
    "key": "dts_account_name",
    "sourcePath": "Any flow action > Account > Name",
    "defaultValue": "Customer"
  },
  {
    "displayName": "Commitment End Date",
    "key": "dts_commitment_end_date",
    "sourcePath": "Any flow action > Subscription > Commitment End Date",
    "defaultValue": "your renewal date"
  }
]
```

## Bound-field output

The bound field remains directly usable as an HTML email body:

```html
<!doctype html>
<html>
  <body>
    <p>Hello {{dts_account_name}},</p>
    <p>Your commitment ends on {{dts_commitment_end_date}}.</p>
  </body>
</html>
<!-- LANDEN_EMAIL_EDITOR_STATE_V1:eyJzY2hlbWFWZXJzaW9uIjoxLCJkZXNpZ24iOi... -->
```

The state comment is Base64 JSON containing the structured design and dynamic-content catalog. Base64 prevents token replacement from modifying the editor state. The pill label and pill markup never enter the send-ready HTML.

## Power Automate resolver

A typical delivery flow:

1. Start from any trigger.
2. Retrieve the Email Communications row by a stable template key.
3. Initialize `RenderedHtml` from the bound email HTML column.
4. Resolve a key/value catalog from any trigger, related row, connector, variable, or previous action.
5. For each value, use a Compose action containing:

```text
replace(
  variables('RenderedHtml'),
  concat('{{', item()?['key'], '}}'),
  coalesce(string(item()?['value']), '')
)
```

6. Set `RenderedHtml` to the Compose output.
7. Validate that no required `{{dts_*}}` marker remains.
8. Send `RenderedHtml` as HTML.

HTML-encode untrusted text values. Validate and attribute-encode link and image URLs. Permit raw HTML only from a trusted or sanitized source.

## Recommended Email Communications table

The control is intended for a general template table rather than for the entity that supplies personalization data.

| Display name | Example logical name | Type | Purpose |
| --- | --- | --- | --- |
| Name | `dts_name` | Primary text | Friendly template name |
| Template Key | `dts_templatekey` | Text/alternate key | Stable lookup value for flows |
| Subject | `dts_subject` | Text | Subject, including optional tokens |
| Email HTML | `dts_emailhtml` | Multiple Lines of Text | Bind this control here |
| Description | `dts_description` | Multiple Lines of Text | Authoring notes |
| Status | standard state/status | Choice | Retire templates safely |

Suggested table logical name: `dts_emailcommunication`. Organization ownership suits a central library; user/team ownership suits business-unit security.

## PCF properties

| Property | Direction | Type | Description |
| --- | --- | --- | --- |
| `emailHtml` | Bound | Multiple | Required HTML and editor-state field |
| `dynamicContentConfig` | Input | Multiple | Optional JSON seed catalog |
| `entityId` | Input | Text | Optional current Email Communication ID |
| `entityName` | Input | Text | Optional current table logical name |
| `unlayerProjectId` | Input | Whole number | Deprecated compatibility input; ignored |

The manifest declares Dataverse Web API access for the surrounding Email Studio authoring and test-send functions. It declares no external editor service.

## Build

From this directory:

```powershell
npm install
npm run build
```

The generated control is under `out/controls`.

Build the explicitly unmanaged solution:

```powershell
cd Solution\EmailEditorPCF
dotnet restore EmailEditorPCF.cdsproj
dotnet build EmailEditorPCF.cdsproj --configuration Release --no-restore
```

The package is `Solution/EmailEditorPCF/bin/Release/EmailEditorPCF.zip`. Its solution manifest contains `<Managed>0</Managed>`.

Push the control into the existing unmanaged solution:

```powershell
pac pcf push --environment https://your-environment.crm.dynamics.com/ --solution-unique-name EmailEditorPCF
```

## Current scope

Implemented:

- local responsive block authoring without an external editor iframe;
- atomic dynamic pills in rich text and property/source fields;
- caret-aware insertion and native block/token drag-and-drop;
- exact `{{dts_*}}` output;
- legacy Unlayer and plain-HTML import;
- Customer Insights-style catalog metadata;
- Dataverse authoring, trigger setup, and test-send integration.

Future candidates include inline conditions, repeated lists, a flow-definition generator, and server-side validation that every required marker was resolved.
