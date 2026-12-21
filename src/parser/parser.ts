// Reads the text of a .hubi file and turns it into a syntax tree (see ast.ts).
//
// The parser only checks the SHAPE of the file: are the words in the right
// places? It does not check the rules. "Does every endpoint have a matching
// permission?" and "does this model exist?" belong to the checker.
//
// The format is line based, so the parser works line by line:
//   - `//` starts a comment (unless it is inside a "string").
//   - A block opens with `kind Name {` on one line and closes with `}` on its own line.
//   - Blocks do not nest.

import {
  Action,
  App,
  Endpoint,
  EndpointAction,
  EndpointInput,
  EndpointReturns,
  Field,
  FieldType,
  HttpMethod,
  HubiFile,
  Model,
  Permission,
  PermissionScope,
} from "./ast";

/** The newest file version this compiler can read. Older files still work. */
export const SUPPORTED_VERSION = { major: 0, minor: 1 };

export class HubiParseError extends Error {
  constructor(
    public readonly line: number,
    message: string,
  ) {
    super(`line ${line}: ${message}`);
    this.name = "HubiParseError";
  }
}

interface Line {
  no: number; // 1-based line number in the original file
  text: string; // trimmed, comment removed, never empty
}

interface KeyValue {
  key: string;
  value: string;
  no: number;
}

const ACTIONS: Action[] = ["create", "read", "update", "delete"];
const SCALARS = ["uuid", "text", "datetime"] as const;
const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export function parse(source: string): HubiFile {
  return new Parser(toLines(source)).parseFile();
}

// ─── Step 1: text to clean lines ─────────────────────────

function toLines(source: string): Line[] {
  const lines: Line[] = [];
  source
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const text = stripComment(raw).trim();
      if (text) lines.push({ no: i + 1, text });
    });
  return lines;
}

function stripComment(raw: string): string {
  let inString = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') inString = !inString;
    else if (!inString && c === "/" && raw[i + 1] === "/") return raw.slice(0, i);
  }
  return raw;
}

// ─── Small helpers ───────────────────────────────────────

function keyValue(l: Line): KeyValue {
  const i = l.text.indexOf(":");
  if (i < 0) {
    throw new HubiParseError(l.no, `Expected a line like "name: value", but found: ${l.text}`);
  }
  const key = l.text.slice(0, i).trim().replace(/\s+/g, " ");
  const value = l.text.slice(i + 1).trim();
  if (!key) throw new HubiParseError(l.no, `This line has a value but no name: ${l.text}`);
  if (!value) throw new HubiParseError(l.no, `"${key}" has no value. Write it as "${key}: ...".`);
  return { key, value, no: l.no };
}

function modelName(raw: string, no: number, what: string): string {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(raw)) {
    throw new HubiParseError(no, `${what} "${raw}" must start with a capital letter and use only letters and numbers, for example "Note".`);
  }
  return raw;
}

function fieldName(raw: string, no: number): string {
  if (!/^[a-z][A-Za-z0-9]*$/.test(raw)) {
    throw new HubiParseError(no, `Field name "${raw}" must start with a small letter and use only letters and numbers, for example "createdAt".`);
  }
  return raw;
}

function quoted(value: string, no: number, key: string): string {
  const m = /^"([^"]*)"$/.exec(value);
  if (!m) throw new HubiParseError(no, `"${key}" must be text in double quotes, for example ${key}: "Something".`);
  return m[1];
}

// ─── Step 2: lines to syntax tree ────────────────────────

class Parser {
  private pos = 0;

  constructor(private readonly lines: Line[]) {}

  private next(): Line | undefined {
    return this.lines[this.pos++];
  }

  parseFile(): HubiFile {
    const first = this.next();
    if (!first) {
      throw new HubiParseError(1, "The file is empty. It must start with its version, for example: hubi 0.1");
    }
    const version = this.parseVersion(first);

    let app: App | undefined;
    let permissions: Permission[] | undefined;
    const models: Model[] = [];
    const endpoints: Endpoint[] = [];

    for (let line = this.next(); line; line = this.next()) {
      const open = /^(app|model|endpoint)\s+([^\s{]+)\s*\{$/.exec(line.text);

      if (open && open[1] === "app") {
        if (app) throw new HubiParseError(line.no, `There can only be one "app" block. The first is on line ${app.line}.`);
        app = this.parseApp(line, open[2], this.readBlock(line));
      } else if (open && open[1] === "model") {
        const model = this.parseModel(line, open[2], this.readBlock(line));
        const clash = models.find((m) => m.name === model.name);
        if (clash) throw new HubiParseError(line.no, `Model "${model.name}" is already defined on line ${clash.line}.`);
        models.push(model);
      } else if (open && open[1] === "endpoint") {
        const endpoint = this.parseEndpoint(line, open[2], this.readBlock(line));
        const clash = endpoints.find((e) => e.name === endpoint.name);
        if (clash) throw new HubiParseError(line.no, `Endpoint "${endpoint.name}" is already defined on line ${clash.line}.`);
        endpoints.push(endpoint);
      } else if (/^permissions\s*\{$/.test(line.text)) {
        if (permissions) throw new HubiParseError(line.no, 'There can only be one "permissions" block.');
        permissions = this.parsePermissions(this.readBlock(line));
      } else if (/^(app|model|endpoint|permissions)\b/.test(line.text)) {
        throw new HubiParseError(line.no, `This block must open with "{" at the end of the line: ${line.text}`);
      } else {
        throw new HubiParseError(line.no, `Expected "app", "model", "permissions" or "endpoint" here, but found: ${line.text}`);
      }
    }

    if (!app) throw new HubiParseError(1, 'The file has no "app" block. Add one, for example: app NotesApi { ... }');
    return { version, app, models, permissions: permissions ?? [], endpoints };
  }

  private parseVersion(l: Line): string {
    const m = /^hubi\s+(\d+)\.(\d+)$/.exec(l.text);
    if (!m) {
      throw new HubiParseError(l.no, `The file must start with its version, for example: hubi 0.1 (found: ${l.text})`);
    }
    const major = Number(m[1]);
    const minor = Number(m[2]);
    const newer =
      major > SUPPORTED_VERSION.major || (major === SUPPORTED_VERSION.major && minor > SUPPORTED_VERSION.minor);
    if (newer) {
      throw new HubiParseError(
        l.no,
        `This file is written for Hubi ${major}.${minor}, but this compiler only reads up to ${SUPPORTED_VERSION.major}.${SUPPORTED_VERSION.minor}. Update Hubi to read it.`,
      );
    }
    return `${major}.${minor}`;
  }

  /** Reads lines until the closing "}" and returns the lines in between. */
  private readBlock(open: Line): Line[] {
    const body: Line[] = [];
    for (let l = this.next(); ; l = this.next()) {
      if (!l) throw new HubiParseError(open.no, 'This block is never closed. Add a line with just "}" at the end.');
      if (l.text === "}") return body;
      if (l.text.endsWith("{")) {
        throw new HubiParseError(l.no, `Blocks cannot sit inside other blocks. Did the block opened on line ${open.no} miss its closing "}"?`);
      }
      body.push(l);
    }
  }

  // ─── app ───────────────────────────────────────────────

  private parseApp(open: Line, rawName: string, body: Line[]): App {
    const name = modelName(rawName, open.no, "App name");
    const values = new Map<string, KeyValue>();
    for (const l of body) {
      const kv = keyValue(l);
      if (!["database", "login", "users"].includes(kv.key)) {
        throw new HubiParseError(kv.no, `Unknown line in "app": "${kv.key}". The app block has: database, login, users.`);
      }
      if (values.has(kv.key)) throw new HubiParseError(kv.no, `"${kv.key}" is written twice in this app.`);
      values.set(kv.key, kv);
    }
    for (const key of ["database", "login", "users"]) {
      if (!values.has(key)) throw new HubiParseError(open.no, `The app is missing "${key}". Add a line like "${key}: ...".`);
    }
    const database = values.get("database")!;
    const login = values.get("login")!;
    const users = values.get("users")!;
    if (database.value !== "postgres") {
      throw new HubiParseError(database.no, `Hubi 0.1 only supports "database: postgres" (found: ${database.value}).`);
    }
    if (login.value !== "jwt") {
      throw new HubiParseError(login.no, `Hubi 0.1 only supports "login: jwt" (found: ${login.value}).`);
    }
    return {
      name,
      database: "postgres",
      login: "jwt",
      users: modelName(users.value, users.no, "User model name"),
      line: open.no,
    };
  }

  // ─── model ─────────────────────────────────────────────

  private parseModel(open: Line, rawName: string, body: Line[]): Model {
    const name = modelName(rawName, open.no, "Model name");
    const fields: Field[] = [];
    for (const l of body) {
      const field = this.parseField(l);
      const clash = fields.find((f) => f.name === field.name);
      if (clash) throw new HubiParseError(l.no, `Field "${field.name}" is already in model ${name} (line ${clash.line}).`);
      fields.push(field);
    }
    if (fields.length === 0) throw new HubiParseError(open.no, `Model ${name} has no fields.`);
    return { name, fields, line: open.no };
  }

  private parseField(l: Line): Field {
    const kv = keyValue(l);
    const name = fieldName(kv.key, kv.no);
    const [typeText, ...rules] = kv.value.split(",").map((s) => s.trim().replace(/\s+/g, " "));

    let type: FieldType;
    if ((SCALARS as readonly string[]).includes(typeText)) {
      type = { kind: "scalar", name: typeText as (typeof SCALARS)[number] };
    } else if (/^[A-Z][A-Za-z0-9]*$/.test(typeText)) {
      type = { kind: "reference", model: typeText };
    } else {
      throw new HubiParseError(kv.no, `Unknown type "${typeText}" for field "${name}". Use ${SCALARS.join(", ")}, or the name of another model.`);
    }

    const field: Field = { name, type, primaryKey: false, unique: false, line: kv.no };
    for (const rule of rules) {
      let m: RegExpExecArray | null;
      if (rule === "primary key") {
        field.primaryKey = true;
      } else if (rule === "required" || rule === "optional") {
        if (field.presence) {
          throw new HubiParseError(kv.no, `Field "${name}" says "${field.presence}" and "${rule}". Pick one.`);
        }
        field.presence = rule;
      } else if (rule === "unique") {
        field.unique = true;
      } else if ((m = /^max length (\d+)$/.exec(rule))) {
        field.maxLength = Number(m[1]);
      } else if ((m = /^set when (created|updated)$/.exec(rule))) {
        field.setWhen = m[1] as "created" | "updated";
      } else {
        throw new HubiParseError(
          kv.no,
          `Unknown rule "${rule}" on field "${name}". Known rules: primary key, required, optional, unique, max length N, set when created, set when updated.`,
        );
      }
    }
    return field;
  }

  // ─── permissions ───────────────────────────────────────

  private parsePermissions(body: Line[]): Permission[] {
    return body.map((l) => {
      const m = /^([a-z][a-z0-9]*)\s+can\s+(\S+)\s+(?:(any)\s+)?([^\s]+)(?:\s+(where\s+owner\s+is\s+current\s+user))?$/.exec(l.text);
      const example = "Write it like: user can read Note where owner is current user";
      if (!m) throw new HubiParseError(l.no, `This permission is not a sentence Hubi understands: ${l.text}. ${example}`);
      const [, subject, action, any, model, where] = m;
      if (!(ACTIONS as string[]).includes(action)) {
        throw new HubiParseError(l.no, `Unknown action "${action}". Use one of: ${ACTIONS.join(", ")}.`);
      }
      modelName(model, l.no, "Model name");
      if (any && where) {
        throw new HubiParseError(l.no, `"any" and "where owner is current user" cannot be used together. Keep one of them.`);
      }
      const scope: PermissionScope = any ? { kind: "any" } : where ? { kind: "owner" } : { kind: "unscoped" };
      return { subject, action: action as Action, model, scope, line: l.no };
    });
  }

  // ─── endpoint ──────────────────────────────────────────

  private parseEndpoint(open: Line, rawName: string, body: Line[]): Endpoint {
    const name = modelName(rawName, open.no, "Endpoint name");
    const seen = new Set<string>();

    let description: string | undefined;
    let request: Endpoint["request"] | undefined;
    let access: "logged in" | undefined;
    let input: EndpointInput[] = [];
    let action: EndpointAction | undefined;
    let whenDenied: Endpoint["whenDenied"];
    const set: Endpoint["set"] = [];
    let hook: Endpoint["hook"];
    let returns: EndpointReturns | undefined;

    for (const l of body) {
      const kv = keyValue(l);
      if (seen.has(kv.key) && kv.key !== "set") {
        throw new HubiParseError(kv.no, `"${kv.key}" is written twice in endpoint ${name}.`);
      }
      seen.add(kv.key);
      let m: RegExpExecArray | null;

      switch (kv.key) {
        case "description":
          description = quoted(kv.value, kv.no, "description");
          break;

        case "request": {
          m = /^([A-Z]+)\s+(\/\S*)$/.exec(kv.value);
          if (!m || !(METHODS as string[]).includes(m[1])) {
            throw new HubiParseError(kv.no, `"request" must be a method and a path, for example: request: GET /notes/{id}. Methods: ${METHODS.join(", ")}.`);
          }
          const params = [...m[2].matchAll(/\{(\w+)\}/g)].map((p) => p[1]);
          request = { method: m[1] as HttpMethod, path: m[2], params };
          break;
        }

        case "access":
          if (kv.value !== "logged in") {
            throw new HubiParseError(kv.no, `Hubi 0.1 only supports "access: logged in" (found: ${kv.value}).`);
          }
          access = "logged in";
          break;

        case "input":
          input = kv.value.split(",").map((part) => {
            const p = /^([a-z][A-Za-z0-9]*)(\s*\(optional\))?$/.exec(part.trim());
            if (!p) throw new HubiParseError(kv.no, `"input" must list field names, for example: input: title, body (optional). Found: ${part.trim()}`);
            return { name: p[1], optional: Boolean(p[2]) };
          });
          break;

        case "action": {
          m = /^(list|create|read|update|delete)\s+([^\s]+?)(\s+by\s+id)?$/.exec(kv.value);
          if (!m) {
            throw new HubiParseError(kv.no, `"action" must look like: action: read Note by id. Actions: list, create, read, update, delete.`);
          }
          const kind = m[1] as EndpointAction["kind"];
          const byId = Boolean(m[3]);
          if (byId && (kind === "list" || kind === "create")) {
            throw new HubiParseError(kv.no, `"${kind}" works on many records or a new one, so it cannot say "by id".`);
          }
          action = { kind, model: modelName(m[2], kv.no, "Model name"), byId };
          break;
        }

        case "when denied":
          m = /^(\d{3})\s+"([^"]*)"$/.exec(kv.value);
          if (!m || m[1][0] !== "4") {
            throw new HubiParseError(kv.no, `"when denied" must be a 4xx status and a message, for example: when denied: 404 "Note not found".`);
          }
          whenDenied = { status: Number(m[1]), message: m[2] };
          break;

        case "set":
          m = /^([a-z][A-Za-z0-9]*)\s+to\s+current\s+user$/.exec(kv.value);
          if (!m) throw new HubiParseError(kv.no, `"set" must look like: set: owner to current user.`);
          set.push({ field: m[1], value: "current user" });
          break;

        case "hook":
          m = /^(before|after)\s+(create|read|update|delete)$/.exec(kv.value);
          if (!m) throw new HubiParseError(kv.no, `"hook" must look like: hook: after create. Use "before" or "after", then ${ACTIONS.join(", ")}.`);
          hook = { timing: m[1] as "before" | "after", action: m[2] as Action };
          break;

        case "returns":
          if (kv.value === "nothing") {
            returns = { kind: "nothing" };
          } else if ((m = /^list of ([^\s]+)$/.exec(kv.value))) {
            returns = { kind: "list", model: modelName(m[1], kv.no, "Model name") };
          } else {
            returns = { kind: "model", model: modelName(kv.value, kv.no, "Model name") };
          }
          break;

        default:
          throw new HubiParseError(
            kv.no,
            `Unknown line in endpoint ${name}: "${kv.key}". An endpoint has: description, request, access, input, action, when denied, set, hook, returns.`,
          );
      }
    }

    const required = { description, request, access, action, returns };
    for (const [key, value] of Object.entries(required)) {
      if (value === undefined) {
        throw new HubiParseError(open.no, `Endpoint ${name} is missing "${key}". Every endpoint needs: description, request, access, action, returns.`);
      }
    }

    return {
      name,
      description: description!,
      request: request!,
      access: access!,
      input,
      action: action!,
      ...(whenDenied && { whenDenied }),
      set,
      ...(hook && { hook }),
      returns: returns!,
      line: open.no,
    };
  }
}
