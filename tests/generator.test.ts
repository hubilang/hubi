import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CheckFailedError, GenerateError, generate, writeProject } from "../src/generator";
import { parse } from "../src/parser";

const notes = readFileSync(join(__dirname, "..", "examples", "notes.hubi"), "utf8").replace(/\r\n/g, "\n");

function build(source = notes): Record<string, string> {
  return Object.fromEntries(generate(parse(source)).map((f) => [f.path, f.content]));
}

describe("generating the notes API", () => {
  const files = build();

  it("writes the expected project files", () => {
    expect(Object.keys(files).sort()).toEqual(
      [
        ".env.example",
        ".gitignore",
        "README.md",
        "package.json",
        "prisma/schema.prisma",
        "src/app.module.ts",
        "src/auth/auth-user.ts",
        "src/auth/auth.module.ts",
        "src/auth/current-user.decorator.ts",
        "src/auth/jwt-auth.guard.ts",
        "src/auth/jwt.strategy.ts",
        "src/casl/ability.factory.ts",
        "src/casl/casl.module.ts",
        "src/main.ts",
        "src/note/dto/create-note.dto.ts",
        "src/note/dto/update-note.dto.ts",
        "src/note/note.controller.ts",
        "src/note/note.custom.ts",
        "src/note/note.module.ts",
        "src/note/note.service.ts",
        "src/prisma/prisma.module.ts",
        "src/prisma/prisma.service.ts",
        "tsconfig.json",
      ].sort(),
    );
  });

  it("writes the Prisma schema, with both sides of the relation", () => {
    const schema = files["prisma/schema.prisma"];
    expect(schema).toContain('provider = "postgresql"');
    expect(schema).toMatch(/title\s+String\s+@db\.VarChar\(200\)/);
    expect(schema).toMatch(/body\s+String\?/);
    expect(schema).toMatch(/email\s+String\s+@unique/);
    expect(schema).toMatch(/updatedAt\s+DateTime\s+@updatedAt/);
    expect(schema).toMatch(/owner\s+User\s+@relation\(fields: \[ownerId\], references: \[id\]\)/);
    expect(schema).toMatch(/notes\s+Note\[\]/);
  });

  it("turns the permissions block into CASL rules", () => {
    const abilities = files["src/casl/ability.factory.ts"];
    for (const action of ["create", "read", "update", "delete"]) {
      expect(abilities).toContain(`can('${action}', 'Note', { ownerId: user.id });`);
    }
    expect(abilities).toContain("// user can read Note where owner is current user");
  });

  it("checks CASL before every database call, and answers 404 when denied", () => {
    const service = files["src/note/note.service.ts"];
    expect(service).toContain("accessibleBy(ability, 'read').ofType('Note')");
    expect(service).toContain("if (!note || !ability.can('read', subject('Note', note))) {");
    expect(service).toContain("throw new NotFoundException('Note not found');");
    expect(service).toContain("const data = { ...dto, ownerId: user.id };");
    expect(service).toContain("ability.can('create'");
    // the permission check comes before the write
    expect(service.indexOf("ability.can('update'")).toBeLessThan(service.indexOf("prisma.note.update"));
    expect(service.indexOf("ability.can('delete'")).toBeLessThan(service.indexOf("prisma.note.delete"));
  });

  it("builds the routes from the endpoints, behind the login guard", () => {
    const controller = files["src/note/note.controller.ts"];
    expect(controller).toContain("@UseGuards(JwtAuthGuard)");
    expect(controller).toContain("@Get('notes')");
    expect(controller).toContain("@Get('notes/:id')");
    expect(controller).toContain("@Post('notes')");
    expect(controller).toContain("@Patch('notes/:id')");
    expect(controller).toContain("@Delete('notes/:id')");
    expect(controller).toContain("@HttpCode(204)");
    expect(controller).toContain("ParseUUIDPipe");
  });

  it("builds DTOs that only accept the listed input", () => {
    expect(files["src/note/dto/create-note.dto.ts"]).toContain("@MaxLength(200)");
    expect(files["src/note/dto/create-note.dto.ts"]).toMatch(/@IsOptional\(\)\n\s+@IsString\(\)\n\s+body\?: string;/);
    expect(files["src/note/dto/update-note.dto.ts"]).toMatch(/@IsOptional\(\)\n\s+@IsString\(\)\n\s+@MaxLength\(200\)\n\s+title\?: string;/);
    expect(files["src/main.ts"]).toContain("forbidNonWhitelisted: true");
  });

  it("generates no module-level state that grows (no leaks by default)", () => {
    for (const [path, content] of Object.entries(files)) {
      if (!path.endsWith(".ts")) continue;
      expect(content, path).not.toMatch(/^(const|let|var) \w+(: [^=]+)? = (\[\]|new Map|new Set|\{\});?$/m);
      expect(content, path).not.toMatch(/\.on\(|addListener|setInterval/);
    }
  });

  it("names the app in package.json", () => {
    const pkg = JSON.parse(files["package.json"]);
    expect(pkg.name).toBe("notes-api");
    expect(pkg.dependencies["@nestjs/common"]).toBeDefined();
  });
});

describe("variations", () => {
  it("lets `any` read every record (no owner filter in the rule)", () => {
    const files = build(notes.replace("  user can read   Note where owner is current user", "  user can read   any Note"));
    expect(files["src/casl/ability.factory.ts"]).toContain("can('read', 'Note');");
    expect(files["src/casl/ability.factory.ts"]).toContain("// user can read any Note");
  });

  it("uses the denial status and message the endpoint asks for", () => {
    const files = build(notes.replace('when denied: 404 "Note not found"\n  returns:     Note\n  // Same', 'when denied: 403 "Not yours"\n  returns:     Note\n  // Same'));
    const service = files["src/note/note.service.ts"];
    expect(service).toContain("throw new ForbiddenException('Not yours');");
    expect(service).toContain("throw new NotFoundException('Note not found');");
  });
});

describe("refusing to generate", () => {
  it("never generates code for a file that breaks the ownership rule", () => {
    const unsafe = notes.replace("  user can read   Note where owner is current user", "  user can read   Note");
    expect(() => generate(parse(unsafe))).toThrow(CheckFailedError);
    try {
      generate(parse(unsafe));
    } catch (e) {
      expect((e as CheckFailedError).report).toContain("any logged-in user could read any note");
    }
  });

  it("says so when input points at a field that does not exist", () => {
    const bad = notes.replace("input:       title, body\n", "input:       title, bodyy\n");
    expect(() => generate(parse(bad))).toThrow(GenerateError);
    expect(() => generate(parse(bad))).toThrow(/no field with that name/);
  });

  it("says so when an endpoint works by id but its path has no {id}", () => {
    const bad = notes.replace("request:     GET /notes/{id}", "request:     GET /notes/one");
    expect(() => generate(parse(bad))).toThrow(/has no \{id\}/);
  });
});

describe("writeProject", () => {
  it("writes every file to disk", () => {
    const dir = mkdtempSync(join(tmpdir(), "hubi-"));
    try {
      const generated = generate(parse(notes));
      writeProject(generated, dir);
      expect(readFileSync(join(dir, "src/note/note.service.ts"), "utf8")).toBe(generated.find((f) => f.path === "src/note/note.service.ts")!.content);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
