import { DynamicContentDefinition, DynamicImageSourceFormat } from "../../types";

export const VALID_TOKEN_KEY = /^[a-z][a-z0-9_]*$/;

export function normalizeTokenKey(value: string): string {
  return value
    .replace(/^{{\s*/, "")
    .replace(/\s*}}$/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");
}

export function suggestTokenKey(displayName: string): string {
  const normalized = normalizeTokenKey(displayName).replace(/^dts_/, "");
  return `dts_${normalized || "field_name"}`;
}

export function isValidTokenKey(key: string): boolean {
  return VALID_TOKEN_KEY.test(key);
}

export function tokenFor(key: string): string {
  return `{{${key}}}`;
}

export function imageRuntimeSource(definition: DynamicContentDefinition): string {
  const token = tokenFor(definition.key);
  const format: DynamicImageSourceFormat = definition.image?.sourceFormat || "auto";
  if (format === "base64") {
    const mimeType = definition.image?.mimeType?.trim() || "image/png";
    return `data:${mimeType};base64,${token}`;
  }
  return token;
}

const INVISIBLE_KEY_START = "\u2063";
const INVISIBLE_KEY_ZERO = "\u200B";
const INVISIBLE_KEY_ONE = "\u200C";

export function encodeInvisibleDynamicKey(key: string): string {
  const bits = Array.from(key).map((character) =>
    character.charCodeAt(0).toString(2).padStart(8, "0"),
  ).join("");
  return `${INVISIBLE_KEY_START}${bits.replace(/0/g, INVISIBLE_KEY_ZERO).replace(/1/g, INVISIBLE_KEY_ONE)}${INVISIBLE_KEY_START}`;
}

export function decodeInvisibleDynamicKey(value: string): string | undefined {
  const bits = Array.from(value).map((character) =>
    character === INVISIBLE_KEY_ZERO ? "0" : character === INVISIBLE_KEY_ONE ? "1" : "",
  ).join("");
  if (!bits || bits.length % 8 !== 0) return undefined;
  let result = "";
  for (let index = 0; index < bits.length; index += 8) {
    result += String.fromCharCode(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return result || undefined;
}
