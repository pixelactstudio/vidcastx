/**
 * Turns the API's OpenAPI document into MDX pages, one per tag. Pure: it takes
 * the parsed document and returns file contents, so it is easy to test.
 * `generate-api-reference.ts` reads the spec and writes the files.
 */

export interface Schema {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  const?: unknown;
  pattern?: string;
  description?: string;
  default?: unknown;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  anyOf?: Schema[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
}

interface Parameter {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: Schema;
}

interface MediaType {
  schema?: Schema;
}

interface Response {
  description?: string;
  content?: Record<string, MediaType>;
}

interface Operation {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: Record<string, string[]>[];
  parameters?: Parameter[];
  requestBody?: { content?: Record<string, MediaType> };
  responses?: Record<string, Response>;
}

export interface Tag {
  name: string;
  description?: string;
}

export interface OpenApiDocument {
  info: { title: string; description?: string };
  tags?: Tag[];
  paths: Record<string, Record<string, Operation>>;
}

export interface GeneratedFile {
  /** Path relative to the API reference directory. */
  path: string;
  content: string;
}

/** Marks a file as ours, so a rerun may overwrite or delete it and nothing else. */
export const GENERATED_MARKER =
  "{/* Generated from openapi.json by `pnpm --filter docs api-reference`. Do not edit. */}";

/** Pages written by hand that sit in the same directory and sidebar. */
const PAGES_BEFORE = ["index"];
const PAGES_AFTER = ["verifying-webhooks"];

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;

const STATUS_TEXT: Record<string, string> = {
  "400": "Bad request",
  "401": "Unauthorized",
  "403": "Forbidden",
  "404": "Not found",
  "409": "Conflict",
  "410": "Gone",
  "429": "Too many requests",
};

const SECURITY_TEXT: Record<string, string> = {
  apiKey: "an API key (`Authorization: Bearer vcx_live_…`)",
  sessionCookie: "a signed-in session cookie",
};

/** Who may call a public operation, by tag: playback is the default. */
const PLAYBACK_PUBLIC_TEXT =
  "None. Videos with a `signed` playback policy need a `token` query parameter (see [Create a playback token](/docs/api-reference/videos#create-a-playback-token)).";
const PUBLIC_TEXT_BY_TAG: Record<string, string> = {
  Uploads:
    "None: the upload token in the path authorizes the request (see [Create a direct upload](/docs/api-reference/uploads#create-a-direct-upload)). Browsers must call from the upload's `corsOrigin`.",
};

const EXAMPLE_BY_NAME: Record<string, string> = {
  url: "https://example.com/webhooks/vidcastx",
  filename: "launch.mp4",
  contentType: "video/mp4",
  title: "Launch video",
  name: "Production",
};

export function isOpenApiDocument(value: unknown): value is OpenApiDocument {
  if (typeof value !== "object" || value === null) return false;
  if (!("paths" in value) || typeof value.paths !== "object" || value.paths === null) return false;
  return "info" in value && typeof value.info === "object";
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");
}

/* ─── Schema → readable text ─────────────────────────────────────────── */

const STRING_COERCIONS = new Set(["numeric", "integer", "boolean"]);

/**
 * Elysia documents query and form values as `string | number`, `string | boolean`
 * and dates as `date-time string | date | number`. Collapse those to the one
 * type a client actually sends or receives.
 */
function simplify(schema: Schema): Schema {
  if (schema.type === "Date") return { ...schema, type: "string", format: "date-time" };
  if (!schema.anyOf) return schema;

  const dateTime = schema.anyOf.find((member) => member.format === "date-time");
  if (dateTime) return { ...schema, anyOf: undefined, type: "string", format: "date-time" };

  const members = schema.anyOf.filter(
    (member) => !(member.type === "string" && STRING_COERCIONS.has(member.format ?? "")),
  );
  const [only] = members;
  if (members.length === 1 && only) return { ...only, ...schema, anyOf: undefined, type: only.type };
  return { ...schema, anyOf: members };
}

function quote(value: unknown): string {
  return typeof value === "string" ? `"${value}"` : String(value);
}

export function describeType(input: Schema): string {
  const schema = simplify(input);
  if (schema.anyOf) return schema.anyOf.map((member) => describeType(member)).join(" | ");
  if (schema.const !== undefined) return quote(schema.const);
  if (schema.enum) return schema.enum.map((value) => quote(value)).join(" | ");

  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  if (types.length === 0) return "any";
  return types
    .map((type) => {
      if (type === "array") return `array<${schema.items ? describeType(schema.items) : "any"}>`;
      if (type === "string" && schema.format === "date-time") return "string (date-time)";
      return type;
    })
    .join(" | ");
}

/** Constraints worth showing next to a field, such as `1–100` or `default 10`. */
export function describeConstraints(input: Schema): string[] {
  const schema = simplify(input);
  const notes: string[] = [];
  if (schema.minimum !== undefined && schema.maximum !== undefined) {
    notes.push(`${String(schema.minimum)} to ${String(schema.maximum)}`);
  } else if (schema.minimum !== undefined) {
    notes.push(`min ${String(schema.minimum)}`);
  } else if (schema.maximum !== undefined) {
    notes.push(`max ${String(schema.maximum)}`);
  }
  if (schema.maxLength !== undefined) notes.push(`max ${String(schema.maxLength)} characters`);
  if (schema.pattern) notes.push(`pattern \`${schema.pattern}\``);
  if (schema.default !== undefined && schema.default !== 0 && schema.default !== "") {
    notes.push(`default \`${JSON.stringify(schema.default)}\``);
  }
  return notes;
}

/* ─── Flattening an object schema into table rows ───────────────────── */

interface Row {
  name: string;
  type: string;
  required: boolean;
  note: string;
}

function noteOf(schema: Schema): string {
  const simple = simplify(schema);
  return [simple.description ?? schema.description ?? "", ...describeConstraints(schema)].filter(Boolean).join(". ");
}

/** The object a schema describes, directly or as the items of an array, and how its fields are joined to the name. */
function objectOf(schema: Schema): { object: Schema; separator: string } | null {
  const simple = simplify(schema);
  if (simple.properties) return { object: simple, separator: "." };
  const item = simple.items ? simplify(simple.items) : null;
  return item?.properties ? { object: item, separator: "[]." } : null;
}

function flattenObject(object: Schema, prefix: string): Row[] {
  return Object.entries(object.properties ?? {}).flatMap(([key, property]) => {
    const name = `${prefix}${key}`;
    const row: Row = {
      name,
      type: describeType(property),
      required: object.required?.includes(key) ?? false,
      note: noteOf(property),
    };
    const child = objectOf(property);
    return child ? [row, ...flattenObject(child.object, `${name}${child.separator}`)] : [row];
  });
}

/** One row per field of an object (or array of objects) schema; nested fields are `parent.child` / `parent[].child`. */
export function flatten(schema: Schema): Row[] {
  const top = objectOf(schema);
  if (!top) return [];
  return flattenObject(top.object, top.separator === "." ? "" : "[].");
}

/* ─── Markdown helpers ──────────────────────────────────────────────── */

function cell(text: string): string {
  return text.replaceAll("|", String.raw`\|`).replaceAll("\n", " ");
}

function code(text: string): string {
  return `\`${cell(text)}\``;
}

/**
 * Prose goes through MDX, where `{` and `<` start expressions and tags.
 * Inline code spans are left alone: MDX does not parse inside them.
 */
function prose(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : part.replaceAll("{", String.raw`\{`).replaceAll("<", "&lt;")))
    .join("");
}

function tableLine(cells: string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function table(header: string[], rows: string[][]): string {
  return [header, header.map(() => "---"), ...rows].map((cells) => tableLine(cells)).join("\n");
}

/** A table whose last column (descriptions) is left out when every cell in it is empty. */
function tableWithNotes(header: string[], rows: string[][]): string {
  const hasNotes = rows.some((row) => row.at(-1) !== "");
  return hasNotes
    ? table(header, rows)
    : table(
        header.slice(0, -1),
        rows.map((row) => row.slice(0, -1)),
      );
}

function fieldTable(rows: Row[], options: { withRequired: boolean }): string {
  const header = options.withRequired ? ["Field", "Type", "Required", "Description"] : ["Field", "Type", "Description"];
  return tableWithNotes(
    header,
    rows.map((row) => {
      const base = [code(row.name), code(row.type)];
      const note = cell(prose(row.note));
      return options.withRequired ? [...base, row.required ? "yes" : "no", note] : [...base, note];
    }),
  );
}

/* ─── Examples ──────────────────────────────────────────────────────── */

function exampleString(name: string, schema: Schema): string {
  const byName = EXAMPLE_BY_NAME[name];
  if (byName) return byName;
  if (schema.format === "date-time") return "2026-01-01T00:00:00Z";
  const prefix = schema.pattern ? /^\^([a-z]+_)/.exec(schema.pattern)?.[1] : undefined;
  if (prefix) return `${prefix}abc123`;
  return `<${name}>`;
}

export function exampleValue(name: string, input: Schema): unknown {
  const schema = simplify(input);
  if (schema.enum && schema.enum.length > 0) return schema.enum[0];
  const type = Array.isArray(schema.type)
    ? (schema.type.find((t) => t !== "null") ?? "string")
    : (schema.type ?? "string");
  switch (type) {
    case "number":
    case "integer": {
      return schema.minimum ?? 1;
    }
    case "boolean": {
      return true;
    }
    case "array": {
      return schema.items ? [exampleValue(name, schema.items)] : [];
    }
    case "object": {
      return exampleObject(schema);
    }
    default: {
      return exampleString(name, schema);
    }
  }
}

function exampleObject(schema: Schema): Record<string, unknown> {
  const properties = Object.entries(schema.properties ?? {});
  const required = properties.filter(([key]) => schema.required?.includes(key));
  // A body of only optional fields still gets a couple, so the example shows its shape.
  const chosen = required.length > 0 ? required : properties.slice(0, 2);
  return Object.fromEntries(chosen.map(([key, property]) => [key, exampleValue(key, property)]));
}

function pathExample(path: string, parameters: Parameter[]): string {
  return path.replaceAll(/\{(\w+)\}/g, (_match, name: string) => {
    const parameter = parameters.find((p) => p.in === "path" && p.name === name);
    return parameter?.schema ? exampleString(name, parameter.schema) : `<${name}>`;
  });
}

function curlExample(method: string, path: string, operation: Operation): string {
  const parameters = operation.parameters ?? [];
  const query = parameters
    .filter((p) => p.in === "query" && p.required)
    .map((p) => `${p.name}=${String(exampleValue(p.name, p.schema ?? {}))}`)
    .join("&");
  const url = `$VIDCASTX_URL${pathExample(path, parameters)}${query ? `?${query}` : ""}`;

  const verb = method === "get" ? "" : `-X ${method.toUpperCase()} `;
  const lines = [`curl ${verb}"${url}"`];
  const accepted = new Set((operation.security ?? []).flatMap((requirement) => Object.keys(requirement)));
  if (accepted.has("apiKey")) lines.push(String.raw`-H "Authorization: Bearer $VIDCASTX_API_KEY"`);
  else if (accepted.has("sessionCookie")) lines.push(String.raw`-b "better-auth.session_token=$VIDCASTX_SESSION"`);

  const body = operation.requestBody?.content?.["application/json"]?.schema;
  if (body?.properties) {
    lines.push(String.raw`-H "Content-Type: application/json"`, `-d '${JSON.stringify(exampleObject(body))}'`);
  }
  if (operation.responses && "302" in operation.responses) lines.splice(1, 0, "-L");
  return lines.join(" \\\n  ");
}

/* ─── Operation sections ────────────────────────────────────────────── */

function authText(operation: Operation): string {
  const requirements = operation.security ?? [];
  if (requirements.length === 0) {
    return PUBLIC_TEXT_BY_TAG[operation.tags?.[0] ?? ""] ?? PLAYBACK_PUBLIC_TEXT;
  }
  const names = requirements.flatMap((requirement) => Object.keys(requirement));
  const text = names.map((name) => SECURITY_TEXT[name] ?? name).join(" or ");
  const only = names.length === 1 && names[0] === "sessionCookie";
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.${only ? " API keys are refused." : ""}`;
}

function parameterSection(parameters: Parameter[]): string[] {
  const groups: [string, string][] = [
    ["path", "Path parameters"],
    ["query", "Query parameters"],
  ];
  return groups.flatMap(([location, title]) => {
    const matching = parameters.filter((p) => p.in === location);
    if (matching.length === 0) return [];
    const rows = matching.map((p) => [
      code(p.name),
      code(describeType(p.schema ?? {})),
      location === "path" || p.required ? "yes" : "no",
      cell(prose([p.description ?? "", ...describeConstraints(p.schema ?? {})].filter(Boolean).join(". "))),
    ]);
    return [`### ${title}`, tableWithNotes(["Name", "Type", "Required", "Description"], rows)];
  });
}

function successSection(operation: Operation): string[] {
  const responses = Object.entries(operation.responses ?? {});
  const success = responses.find(([status]) => status.startsWith("2"));
  const redirect = responses.find(([status]) => status.startsWith("3"));
  const lines: string[] = [];

  if (success) {
    const [status, response] = success;
    const json = response.content?.["application/json"]?.schema;
    const [otherType] = Object.keys(response.content ?? {});
    lines.push(`### Response ${status}`);
    const rows = json ? flatten(json) : [];
    if (rows.length > 0) lines.push(fieldTable(rows, { withRequired: false }));
    else if (json) lines.push(`Returns ${code(describeType(json))}.`);
    else if (otherType) lines.push(`Returns ${code(otherType)}.`);
  } else if (redirect) {
    lines.push(`### Response ${redirect[0]}`, prose(redirect[1].description ?? "Redirect."));
  }

  const errors = responses.filter(([status]) => /^[45]/.test(status));
  if (errors.length > 0) {
    const items = errors.map(([status, response]) => {
      const meaning = STATUS_TEXT[status] ?? "Error";
      const detail =
        response.description && !response.description.startsWith("Response for status")
          ? `: ${response.description}`
          : "";
      return `- ${code(status)} ${meaning}${prose(detail)}`;
    });
    lines.push("### Errors", `Errors are JSON, ${code('{ "error": "message" }')}.`, items.join("\n"));
  }
  return lines;
}

function operationSection(method: string, path: string, operation: Operation): string {
  const requestRows = operation.requestBody?.content?.["application/json"]?.schema;
  const parts = [
    `## ${prose(operation.summary ?? `${method.toUpperCase()} ${path}`)}`,
    `${code(method.toUpperCase())} ${code(path)}`,
    ...(operation.description ? [prose(operation.description)] : []),
    `**Authentication.** ${authText(operation)}`,
    ...parameterSection(operation.parameters ?? []),
    ...(requestRows && flatten(requestRows).length > 0
      ? ["### Request body", "JSON.", fieldTable(flatten(requestRows), { withRequired: true })]
      : []),
    ...successSection(operation),
    "### Example",
    `\`\`\`bash\n${curlExample(method, path, operation)}\n\`\`\``,
  ];
  return parts.join("\n\n");
}

/* ─── Pages ─────────────────────────────────────────────────────────── */

function operationsByTag(
  document: OpenApiDocument,
): Map<string, { method: string; path: string; operation: Operation }[]> {
  const byTag = new Map<string, { method: string; path: string; operation: Operation }[]>();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      const tag = operation?.tags?.[0];
      if (!operation || !tag) continue;
      byTag.set(tag, [...(byTag.get(tag) ?? []), { method, path, operation }]);
    }
  }
  return byTag;
}

function frontmatter(title: string, description: string): string {
  return `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---`;
}

function tagPage(tag: Tag, operations: { method: string; path: string; operation: Operation }[]): GeneratedFile {
  const description = tag.description ?? `${tag.name} endpoints.`;
  const sections = operations.map(({ method, path, operation }) => operationSection(method, path, operation));
  const content = [frontmatter(tag.name, description), GENERATED_MARKER, prose(description), ...sections].join("\n\n");
  return { path: `${slugify(tag.name)}.mdx`, content: `${content}\n` };
}

/** Every generated page plus the `meta.json` that puts them in the sidebar. */
export function renderApiReference(document: OpenApiDocument): GeneratedFile[] {
  const byTag = operationsByTag(document);
  const tags = (document.tags ?? []).filter((tag) => byTag.has(tag.name));
  const pages = tags.map((tag) => tagPage(tag, byTag.get(tag.name) ?? []));
  const meta = {
    title: "API reference",
    pages: [...PAGES_BEFORE, ...tags.map((tag) => slugify(tag.name)), ...PAGES_AFTER],
  };
  return [...pages, { path: "meta.json", content: `${JSON.stringify(meta, null, 2)}\n` }];
}
