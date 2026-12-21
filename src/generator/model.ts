// For each model that has endpoints, writes its NestJS module, controller,
// service and request DTOs.
//
// Every permission check in the service goes through CASL (`ability.can` for
// one record, `accessibleBy` for lists), so the generated code enforces the
// same permissions the checker proved.

import { Endpoint, HubiFile, Model } from "../parser";
import { customFile, HookSpec, hookSpec } from "./hooks";
import { primaryKey } from "./prisma";
import { GenerateError, GeneratedFile, Imports, kebab, lowerFirst, q } from "./util";

export interface ModelModule {
  files: GeneratedFile[];
  cls: string; // e.g. NoteModule
  path: string; // import path from src/, e.g. note/note.module
}

export function modelModule(file: HubiFile, model: Model, endpoints: Endpoint[]): ModelModule {
  const dir = `src/${kebab(model.name)}`;
  const base = kebab(model.name);
  const files: GeneratedFile[] = [];

  for (const e of endpoints) {
    if (e.input.length > 0) files.push({ path: `${dir}/dto/${kebab(e.name)}.dto.ts`, content: dto(model, e) });
  }
  const hooks = endpoints.flatMap((e) => hookSpec(model, e) ?? []);
  files.push({ path: `${dir}/${base}.service.ts`, content: service(file, model, endpoints, hooks) });
  files.push({ path: `${dir}/${base}.controller.ts`, content: controller(file, model, endpoints) });
  files.push({ path: `${dir}/${base}.module.ts`, content: moduleFile(model, hooks.length > 0) });
  if (hooks.length > 0) files.push(customFile(model, hooks, dir));

  return { files, cls: `${model.name}Module`, path: `${base}/${base}.module` };
}

const dtoName = (e: Endpoint): string => `${e.name}Dto`;

// ─── DTOs: what a caller may send ────────────────────────

function dto(model: Model, e: Endpoint): string {
  const imp = new Imports();
  const props: string[] = [];

  for (const input of e.input) {
    const field = model.fields.find((f) => f.name === input.name);
    if (!field) {
      throw new GenerateError(`${e.name} takes "${input.name}" as input, but ${model.name} has no field with that name.`);
    }
    if (field.type.kind === "reference") {
      throw new GenerateError(`${e.name} takes "${input.name}" as input, which points at another model. Hubi 0.1 cannot generate that yet.`);
    }
    const optional = input.optional || field.presence === "optional";
    const decorators: string[] = [];
    if (optional) {
      imp.add("class-validator", "IsOptional");
      decorators.push("@IsOptional()");
    }
    if (field.type.name === "text") {
      imp.add("class-validator", "IsString");
      decorators.push("@IsString()");
      if (field.maxLength) {
        imp.add("class-validator", "MaxLength");
        decorators.push(`@MaxLength(${field.maxLength})`);
      }
    } else if (field.type.name === "uuid") {
      imp.add("class-validator", "IsUUID");
      decorators.push("@IsUUID()");
    } else {
      imp.add("class-validator", "IsDateString");
      decorators.push("@IsDateString()");
    }
    props.push([...decorators.map((d) => `  ${d}`), `  ${input.name}${optional ? "?" : "!"}: string;`].join("\n"));
  }

  return `${imp.render()}

export class ${dtoName(e)} {
${props.join("\n\n")}
}
`;
}

// ─── Service: the permission checks and the database calls ──

function exceptionFor(status: number, message: string): { cls: string; expr: string } {
  switch (status) {
    case 403:
      return { cls: "ForbiddenException", expr: `new ForbiddenException(${q(message)})` };
    case 404:
      return { cls: "NotFoundException", expr: `new NotFoundException(${q(message)})` };
    case 401:
      return { cls: "UnauthorizedException", expr: `new UnauthorizedException(${q(message)})` };
    case 400:
      return { cls: "BadRequestException", expr: `new BadRequestException(${q(message)})` };
    default:
      return { cls: "HttpException", expr: `new HttpException(${q(message)}, ${status})` };
  }
}

function service(file: HubiFile, model: Model, endpoints: Endpoint[], hooks: HookSpec[]): string {
  const imp = new Imports();
  imp.add("@nestjs/common", "Injectable");
  imp.add("../auth/auth-user", "AuthUser");
  imp.add("../casl/ability.factory", "AbilityFactory");
  imp.add("../prisma/prisma.service", "PrismaService");

  const methods = endpoints.map((e) => serviceMethod(model, e, imp, hooks.find((h) => h.endpoint === e)));

  let custom = "";
  if (hooks.length > 0) {
    imp.add(`./${kebab(model.name)}.custom`, `${model.name}Custom`);
    custom = `\n    private readonly custom: ${model.name}Custom,`;
  }

  return `${imp.render()}

@Injectable()
export class ${model.name}Service {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abilities: AbilityFactory,${custom}
  ) {}

${methods.join("\n\n")}
}
`;
}

function serviceMethod(model: Model, e: Endpoint, imp: Imports, hook?: HookSpec): string {
  const name = model.name;
  const delegate = lowerFirst(name);
  const kind = e.action.kind;
  const action = kind === "list" ? "read" : kind;

  const args = ["user: AuthUser"];
  if (e.action.byId) args.push("id: string");
  if (e.input.length > 0) {
    args.push(`dto: ${dtoName(e)}`);
    imp.add(`./dto/${kebab(e.name)}.dto`, dtoName(e));
  }

  const body: string[] = [`const ability = this.abilities.forUser(user);`];

  // What to throw when a request is denied.
  const denied = e.whenDenied ? exceptionFor(e.whenDenied.status, e.whenDenied.message) : exceptionFor(403, "");
  const deniedExpr = e.whenDenied ? denied.expr : "new ForbiddenException()";
  const notFound = e.whenDenied?.status === 404 ? e.whenDenied.message : `${name} not found`;

  // The hook call for this endpoint, if it has one. The permission checks
  // above it have already run by the time it is placed.
  const callHook = (when: "before" | "after", ...argNames: string[]): string[] =>
    hook && hook.timing === when ? [`await this.custom.${hook.method}(${["user", ...argNames].join(", ")});`] : [];
  const saved = (varName: string, call: string, ...hookArgs: string[]): string[] =>
    hook?.timing === "after"
      ? [`const ${varName} = await ${call};`, ...callHook("after", ...hookArgs), `return ${varName};`]
      : [`return ${call};`];

  if (kind === "list") {
    imp.add("@casl/prisma", "accessibleBy");
    const records = `${lowerFirst(name)}s`;
    const find = `this.prisma.${delegate}.findMany({ where: accessibleBy(ability, ${q("read")}).ofType(${q(name)}) })`;
    body.push(...callHook("before"), ...saved(records, find, records));
  } else if (kind === "create") {
    imp.add("@casl/ability", "subject");
    imp.add("@nestjs/common", denied.cls);
    const parts = [...(e.input.length > 0 ? ["...dto"] : []), ...e.set.map((s) => `${s.field}Id: user.id`)];
    body.push(`const data = { ${parts.join(", ")} };`);
    body.push(`// The record does not exist yet, so CASL tests the fields we have.`);
    imp.add("@prisma/client", name);
    body.push(`if (!ability.can(${q("create")}, subject(${q(name)}, data as unknown as ${name}))) {`, `  throw ${deniedExpr};`, `}`);
    body.push(...callHook("before", "data"), ...saved("created", `this.prisma.${delegate}.create({ data })`, "created"));
  } else {
    // read, update and delete all start by loading the record
    imp.add("@casl/ability", "subject");
    imp.add("@nestjs/common", "NotFoundException");
    body.push(`const ${delegate} = await this.prisma.${delegate}.findUnique({ where: { id } });`);
    const can = `ability.can(${q(action)}, subject(${q(name)}, ${delegate}))`;
    if (e.whenDenied?.status === 404) {
      // Missing and not-yours get the same answer, so nobody can guess ids.
      body.push(`if (!${delegate} || !${can}) {`, `  throw new NotFoundException(${q(notFound)});`, `}`);
    } else {
      imp.add("@nestjs/common", denied.cls, "ForbiddenException");
      body.push(`if (!${delegate}) {`, `  throw new NotFoundException(${q(notFound)});`, `}`);
      body.push(`if (!${can}) {`, `  throw ${deniedExpr};`, `}`);
    }
    if (kind === "read") {
      body.push(...callHook("before", delegate), ...callHook("after", delegate), `return ${delegate};`);
    }
    if (kind === "update") {
      const call = `this.prisma.${delegate}.update({ where: { id }, data: dto })`;
      body.push(...callHook("before", delegate, ...(e.input.length > 0 ? ["dto"] : [])), ...saved("updated", call, "updated"));
    }
    if (kind === "delete") {
      body.push(...callHook("before", delegate), `await this.prisma.${delegate}.delete({ where: { id } });`, ...callHook("after", delegate));
    }
  }

  return `  async ${lowerFirst(e.name)}(${args.join(", ")}) {\n${body.map((l) => "    " + l).join("\n")}\n  }`;
}

// ─── Controller: the routes ──────────────────────────────

function controller(file: HubiFile, model: Model, endpoints: Endpoint[]): string {
  const imp = new Imports();
  imp.add("@nestjs/common", "Controller", "UseGuards");
  imp.add("../auth/auth-user", "AuthUser");
  imp.add("../auth/current-user.decorator", "CurrentUser");
  imp.add("../auth/jwt-auth.guard", "JwtAuthGuard");
  imp.add(`./${kebab(model.name)}.service`, `${model.name}Service`);

  const methods = endpoints.map((e) => {
    const verb = e.request.method[0] + e.request.method.slice(1).toLowerCase();
    imp.add("@nestjs/common", verb);
    const route = e.request.path.replace(/^\//, "").replace(/\{(\w+)\}/g, ":$1");

    const params = ["@CurrentUser() user: AuthUser"];
    const call = ["user"];
    if (e.action.byId) {
      if (!e.request.params.includes("id")) {
        throw new GenerateError(`${e.name} works "by id", but its path ${e.request.path} has no {id}.`);
      }
      imp.add("@nestjs/common", "Param");
      const idType = primaryKey(model).type;
      if (idType.kind === "scalar" && idType.name === "uuid") {
        imp.add("@nestjs/common", "ParseUUIDPipe");
        params.push(`@Param('id', ParseUUIDPipe) id: string`);
      } else {
        params.push(`@Param('id') id: string`);
      }
      call.push("id");
    }
    if (e.input.length > 0) {
      imp.add("@nestjs/common", "Body");
      imp.add(`./dto/${kebab(e.name)}.dto`, dtoName(e));
      params.push(`@Body() dto: ${dtoName(e)}`);
      call.push("dto");
    }

    const decorators = [`  @${verb}(${q(route)})`];
    if (e.returns.kind === "nothing") {
      imp.add("@nestjs/common", "HttpCode");
      decorators.push("  @HttpCode(204)");
    }
    const name = lowerFirst(e.name);
    return `${e.description ? `  // ${e.description}\n` : ""}${decorators.join("\n")}\n  ${name}(${params.join(", ")}) {\n    return this.service.${name}(${call.join(", ")});\n  }`;
  });

  return `${imp.render()}

@Controller()
@UseGuards(JwtAuthGuard)
export class ${model.name}Controller {
  constructor(private readonly service: ${model.name}Service) {}

${methods.join("\n\n")}
}
`;
}

function moduleFile(model: Model, hasHooks: boolean): string {
  const base = kebab(model.name);
  const custom = hasHooks ? `import { ${model.name}Custom } from './${base}.custom';\n` : "";
  const providers = hasHooks ? `${model.name}Service, ${model.name}Custom` : `${model.name}Service`;
  return `import { Module } from '@nestjs/common';
import { ${model.name}Controller } from './${base}.controller';
${custom}import { ${model.name}Service } from './${base}.service';

@Module({
  controllers: [${model.name}Controller],
  providers: [${providers}],
})
export class ${model.name}Module {}
`;
}
