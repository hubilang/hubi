// The syntax tree: what the parser hands to the checker and the generator.
// Every node carries the line it came from, so later stages can point at it.

export type Action = "create" | "read" | "update" | "delete";

export interface HubiFile {
  version: string; // e.g. "0.1"
  app: App;
  models: Model[];
  permissions: Permission[];
  endpoints: Endpoint[];
}

export interface App {
  name: string;
  database: "postgres";
  login: "jwt";
  users: string; // name of the user model
  line: number;
}

// ─── Data ────────────────────────────────────────────────

export type FieldType =
  | { kind: "scalar"; name: "uuid" | "text" | "datetime" }
  | { kind: "reference"; model: string }; // e.g. owner: User

export interface Field {
  name: string;
  type: FieldType;
  // "required" or "optional" exactly as written. Undefined when the line
  // says neither (for example an id). The checker decides if that is allowed.
  presence?: "required" | "optional";
  primaryKey: boolean;
  unique: boolean;
  maxLength?: number;
  setWhen?: "created" | "updated";
  line: number;
}

export interface Model {
  name: string;
  fields: Field[];
  line: number;
}

// ─── Permissions ─────────────────────────────────────────

export type PermissionScope =
  | { kind: "owner" } // where owner is current user
  | { kind: "any" } // user can read any Note
  | { kind: "unscoped" }; // neither written. The checker rejects this.

export interface Permission {
  subject: string; // "user" in v1
  action: Action;
  model: string;
  scope: PermissionScope;
  line: number;
}

// ─── Endpoints ───────────────────────────────────────────

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface EndpointAction {
  kind: "list" | Action;
  model: string;
  byId: boolean;
}

export interface EndpointInput {
  name: string;
  optional: boolean;
}

export type EndpointReturns =
  | { kind: "nothing" }
  | { kind: "model"; model: string }
  | { kind: "list"; model: string };

export interface Endpoint {
  name: string;
  description: string;
  request: { method: HttpMethod; path: string; params: string[] };
  access: "logged in";
  input: EndpointInput[];
  action: EndpointAction;
  whenDenied?: { status: number; message: string };
  set: { field: string; value: "current user" }[];
  hook?: { timing: "before" | "after"; action: Action };
  returns: EndpointReturns;
  line: number;
}
