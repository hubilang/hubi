// Proves the one rule Hubi 0.1 cares about: a user can only reach their own data.
//
// The checker takes the syntax tree from the parser and returns a list of
// problems. An empty list means the rule holds. Every problem says which
// endpoint, why it is unsafe, and the exact line that fixes it.
//
// Terms used below:
//   - A model "has an owner" when it has a field called `owner` that points at
//     the app's user model (see `app { users: User }`).
//   - An endpoint's action maps to a permission: `list` uses the `read`
//     permission, every other action uses the permission with its own name.

import { Action, Endpoint, Field, HubiFile, Model, Permission } from "../parser";

export type DiagnosticCode =
  | "no-permission" // an endpoint's action has no matching permission
  | "no-owner-condition" // a permission on an owned model has no owner condition and no `any`
  | "owner-not-set" // a create endpoint never sets the owner
  | "owner-in-input" // the caller is allowed to send the owner themselves
  | "owner-field-missing" // "where owner is current user" on a model with no owner
  | "unknown-model" // a permission or endpoint names a model that doesn't exist
  | "unknown-subject" // a permission is for someone other than `user`
  | "users-model-missing"; // `app { users: X }` names a model that doesn't exist

export interface Diagnostic {
  code: DiagnosticCode;
  line: number;
  endpoint?: string; // the endpoint this is about, when there is one
  problem: string; // what is wrong and why it is unsafe
  fix?: string; // the exact line to write
  orFix?: string; // an alternative line, when the user really means something else
}

export function check(file: HubiFile): Diagnostic[] {
  const out: Diagnostic[] = [];
  const models = new Map<string, Model>(file.models.map((m) => [m.name, m]));
  const hasOwner = (name: string): boolean => {
    const m = models.get(name);
    return m !== undefined && ownerField(file, m) !== undefined;
  };

  if (!models.has(file.app.users)) {
    out.push({
      code: "users-model-missing",
      line: file.app.line,
      problem: `The app says its users are "${file.app.users}", but there is no model called ${file.app.users}.`,
      fix: `model ${file.app.users} { ... }`,
    });
  }

  // ─── Permissions, on their own ─────────────────────────

  for (const p of file.permissions) {
    if (p.subject !== "user") {
      out.push({
        code: "unknown-subject",
        line: p.line,
        problem: `Hubi 0.1 only knows the subject "user" (found "${p.subject}"). Roles come in a later version.`,
        fix: sentence({ ...p, subject: "user" }),
      });
      continue;
    }
    if (!models.has(p.model)) {
      out.push(unknownModel(p.model, p.line));
      continue;
    }
    const owned = hasOwner(p.model);

    if (p.scope.kind === "owner" && !owned) {
      out.push({
        code: "owner-field-missing",
        line: p.line,
        problem: `"${sentence(p)}" talks about an owner, but ${p.model} has no "owner" field pointing at ${file.app.users}.`,
        fix: `owner: ${file.app.users}, required   (add this line to model ${p.model})`,
      });
    }

    if (p.scope.kind === "unscoped" && owned) {
      // Report once per endpoint that uses this permission, so each message
      // can name the endpoint. If no endpoint uses it yet, report it once.
      const users = file.endpoints.filter((e) => usesPermission(e, p));
      for (const e of users.length > 0 ? users : [undefined]) {
        out.push({
          code: "no-owner-condition",
          line: e ? e.line : p.line,
          endpoint: e?.name,
          problem: `"${sentence(p)}" (line ${p.line}) has no owner condition, so ${whyUnsafe(p)}.`,
          fix: `${sentence(p)} where owner is current user`,
          orFix: `${p.subject} can ${p.action} any ${p.model}`,
        });
      }
    }
  }

  // ─── Endpoints ─────────────────────────────────────────

  for (const e of file.endpoints) {
    const model = models.get(e.action.model);
    if (!model) {
      out.push({ ...unknownModel(e.action.model, e.line), endpoint: e.name });
      continue;
    }
    const owned = hasOwner(model.name);
    const permAction = permissionFor(e);
    const matching = file.permissions.filter(
      (p) => p.subject === "user" && p.model === model.name && p.action === permAction,
    );

    if (matching.length === 0) {
      const fix = owned
        ? `user can ${permAction} ${model.name} where owner is current user`
        : `user can ${permAction} any ${model.name}`;
      out.push({
        code: "no-permission",
        line: e.line,
        endpoint: e.name,
        problem: `${e.name} uses "${e.action.kind} ${model.name}", but no permission says who can ${permAction} a ${noun(model.name)}, so Hubi cannot prove it only reaches the user's own data.`,
        fix,
      });
    }

    if (!owned) continue;

    // The caller must never choose who owns a record.
    if (e.input.some((i) => i.name === "owner")) {
      out.push({
        code: "owner-in-input",
        line: e.line,
        endpoint: e.name,
        problem: `${e.name} lets the caller send "owner" as input, so a user could create or hand over a ${noun(model.name)} in someone else's name.`,
        fix: `Remove "owner" from the input line, for example: input: ${
          e.input
            .filter((i) => i.name !== "owner")
            .map((i) => i.name + (i.optional ? " (optional)" : ""))
            .join(", ") || "title"
        }`,
      });
    }

    // A create that must be owned has to set the owner to the current user.
    if (e.action.kind === "create") {
      const needsOwner = matching.some((p) => p.scope.kind === "owner") && !matching.some((p) => p.scope.kind === "any");
      const setsOwner = e.set.some((s) => s.field === "owner" && s.value === "current user");
      if (needsOwner && !setsOwner) {
        out.push({
          code: "owner-not-set",
          line: e.line,
          endpoint: e.name,
          problem: `${e.name} creates a ${noun(model.name)} but never says who owns it. The permission only allows a user's own ${noun(model.name)}s, so the owner would be empty or chosen by the caller.`,
          fix: `set:         owner to current user   (add this line after the "action:" line)`,
        });
      }
    }
  }

  return out.sort((a, b) => a.line - b.line);
}

/** Turns problems into the text `hubi build` prints. */
export function formatDiagnostics(diagnostics: Diagnostic[]): string {
  return diagnostics
    .map((d) => {
      const where = d.endpoint ? `${d.endpoint} (line ${d.line})` : `line ${d.line}`;
      const lines = [`✗ ${where}: ${d.problem}`];
      if (d.fix) lines.push(`  Fix: ${d.fix}`);
      if (d.orFix) lines.push(`  Or, if that's really what you want, write: ${d.orFix}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

// ─── Helpers ─────────────────────────────────────────────

function ownerField(file: HubiFile, model: Model): Field | undefined {
  const f = model.fields.find((field) => field.name === "owner");
  return f && f.type.kind === "reference" && f.type.model === file.app.users ? f : undefined;
}

function permissionFor(e: Endpoint): Action {
  return e.action.kind === "list" ? "read" : e.action.kind;
}

function usesPermission(e: Endpoint, p: Permission): boolean {
  return e.action.model === p.model && permissionFor(e) === p.action;
}

function sentence(p: Permission): string {
  return `${p.subject} can ${p.action} ${p.scope.kind === "any" ? "any " : ""}${p.model}`;
}

/** "TodoItem" becomes "todo item". */
function noun(model: string): string {
  return model.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

function whyUnsafe(p: Permission): string {
  const n = noun(p.model);
  switch (p.action) {
    case "read":
      return `any logged-in user could read any ${n}`;
    case "update":
      return `any logged-in user could change any ${n}`;
    case "delete":
      return `any logged-in user could delete any ${n}`;
    case "create":
      return `any logged-in user could create a ${n} in someone else's name`;
  }
}

function unknownModel(name: string, line: number): Diagnostic {
  return {
    code: "unknown-model",
    line,
    problem: `There is no model called "${name}".`,
    fix: `model ${name} { ... }   (or fix the spelling)`,
  };
}
