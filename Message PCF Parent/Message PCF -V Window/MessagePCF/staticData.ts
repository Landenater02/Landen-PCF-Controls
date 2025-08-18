export const StaticInstancesSchema = {
    $schema: "http://json-schema.org/draft-04/schema#",
    type: "object",
    properties: {
        instances: {
            type: "array",
            items: {type: "object", properties: {
                name: {
                    type: "string",
                },
                isCanvas: {
                    type: "boolean",
                }
            }
        }}}};


/*actual schema:
{"action":"callFunction","sender":"upper","target":"customPage","message":{"function":"updateField","data":{"value":"hello world from model driven"}}}*/

export const StaticOutputSchema = {
    $schema: "http://json-schema.org/draft-04/schema#",
    type: "object",
    properties: {
        action: {
            type: "string",
        },
        sender: {
            type: "string",
        },
        target: {
            type: "string",
        },
        message: {
            type: "object",
            properties: {
                function: {
                    type: "string",
                },
                data: {
                    type: "object",
                    properties: {
                        value: { type: "string" }
                    }
                },
            },
            additionalProperties: true, // Allow other properties beyond function, data, text
        },
    },
    additionalProperties: true, // Allow other top-level properties
};