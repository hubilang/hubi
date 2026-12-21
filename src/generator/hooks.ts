// Hook files: the place for custom code.
//
// An endpoint that says `hook: after create` gets a method in the model's
// <name>.custom.ts file. Hubi writes that file once and never overwrites it.
//
// The generated service always checks permissions first, then calls the hook.
// A hook cannot change what is saved or returned: "before" hooks get a
// read-only copy, and the return value of every hook is ignored.

import { Endpoint, Model } from "../parser";
import { GenerateError, GeneratedFile, Imports, kebab, lowerFirst, plural } from "./util";

export interface HookSpec {
  endpoint: Endpoint;
  timing: "before" | "after";
  method: string; // e.g. afterCreateNote
  params: { name: string; type: string }[]; // after the leading `user: AuthUser`
  doc: string;
}

export function hookSpec(model: Model, e: Endpoint): HookSpec | undefined {
  if (!e.hook) return undefined;
  const { timing, action } = e.hook;
  const kind = e.action.kind;
  const expected = kind === "list" ? "read" : kind;
  if (action !== expected) {
    throw new GenerateError(
      `${e.name} says "hook: ${timing} ${action}", but the endpoint does "${kind}". Write "hook: ${timing} ${expected}".`,
    );
  }

  const M = model.name;
  const rec = lowerFirst(M);
  const dto = `${e.name}Dto`;
  let params: { name: string; type: string }[];

  if (kind === "list") {
    params = timing === "before" ? [] : [{ name: plural(rec), type: `${M}[]` }];
  } else if (kind === "create") {
    params = timing === "before" ? [{ name: "data", type: `Readonly<Prisma.${M}UncheckedCreateInput>` }] : [{ name: rec, type: M }];
  } else if (kind === "update" && timing === "before") {
    params = [{ name: rec, type: M }, ...(e.input.length > 0 ? [{ name: "dto", type: `Readonly<${dto}>` }] : [])];
  } else {
    params = [{ name: rec, type: M }];
  }

  const what: Record<string, string> = {
    list: "lists",
    read: "reads",
    create: "creates",
    update: "updates",
    delete: "deletes",
  };
  const doc =
    timing === "before"
      ? `Runs before ${e.name} ${what[kind]} anything. Permissions were already checked. Throw to stop the request.`
      : `Runs after ${e.name} has finished. Permissions were already checked. The response is already decided, so this cannot change it.`;

  return { endpoint: e, timing, method: `${timing}${e.name}`, params, doc };
}

/** The method as it appears in the hook file. */
export function stubFor(spec: HookSpec): string {
  const params = ["user: AuthUser", ...spec.params.map((p) => `${p.name}: ${p.type}`)].join(", ");
  return `  /** ${spec.doc} */
  async ${spec.method}(${params}): Promise<void> {
    // Your code goes here. For example: send an email, or call another service.
  }`;
}

export function customFile(model: Model, specs: HookSpec[], dir: string): GeneratedFile {
  const imp = new Imports();
  imp.add("@nestjs/common", "Injectable");
  imp.add("../auth/auth-user", "AuthUser");

  const types = specs.flatMap((s) => s.params.map((p) => p.type)).join(" ");
  const prismaNames = [] as string[];
  if (/\bPrisma\./.test(types)) prismaNames.push("Prisma");
  if (new RegExp(`\\b${model.name}\\b`).test(types)) prismaNames.push(model.name);
  if (prismaNames.length > 0) imp.add("@prisma/client", ...prismaNames);
  for (const s of specs) {
    if (s.params.some((p) => p.type.includes(`${s.endpoint.name}Dto`))) {
      imp.add(`./dto/${kebab(s.endpoint.name)}.dto`, `${s.endpoint.name}Dto`);
    }
  }

  const content = `// This file is yours. Hubi created it once and will never overwrite it.
// Hubi has already checked permissions before any method here runs.
// A hook cannot change what is saved or returned.
// Keep state in the database, not in lists or maps that grow with every request.
${imp.render()}

@Injectable()
export class ${model.name}Custom {
${specs.map(stubFor).join("\n\n")}
}
`;

  return {
    path: `${dir}/${kebab(model.name)}.custom.ts`,
    content,
    custom: { hooks: specs.map((s) => ({ method: s.method, stub: stubFor(s) })) },
  };
}
