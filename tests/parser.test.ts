import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { HubiParseError, parse, parseFile } from "../src/parser";

const notes = parseFile(join(__dirname, "..", "examples", "notes.hubi"));

// A small valid file the error tests can break one piece at a time.
const valid = `hubi 0.1
app A {
  database: postgres
  login: jwt
  users: User
}
model User {
  id: uuid, primary key
}
`;

function errorOf(source: string): HubiParseError {
  try {
    parse(source);
  } catch (e) {
    expect(e).toBeInstanceOf(HubiParseError);
    return e as HubiParseError;
  }
  throw new Error("expected a parse error");
}

describe("parsing examples/notes.hubi", () => {
  it("reads the version and app", () => {
    expect(notes.version).toBe("0.1");
    expect(notes.app).toMatchObject({ name: "NotesApi", database: "postgres", login: "jwt", users: "User" });
  });

  it("reads the models and their fields", () => {
    expect(notes.models.map((m) => m.name)).toEqual(["User", "Note"]);
    const note = notes.models[1];
    const field = (n: string) => note.fields.find((f) => f.name === n)!;
    expect(field("title")).toMatchObject({ presence: "required", maxLength: 200 });
    expect(field("body").presence).toBe("optional");
    expect(field("owner").type).toEqual({ kind: "reference", model: "User" });
    expect(field("id").primaryKey).toBe(true);
    expect(field("updatedAt").setWhen).toBe("updated");
    expect(notes.models[0].fields.find((f) => f.name === "email")).toMatchObject({ unique: true });
  });

  it("reads the four permissions as owner-only", () => {
    expect(notes.permissions.map((p) => p.action)).toEqual(["create", "read", "update", "delete"]);
    for (const p of notes.permissions) {
      expect(p).toMatchObject({ subject: "user", model: "Note", scope: { kind: "owner" } });
    }
  });

  it("reads the five endpoints in order", () => {
    expect(notes.endpoints.map((e) => e.name)).toEqual(["ListMyNotes", "GetNote", "CreateNote", "UpdateNote", "DeleteNote"]);
  });

  it("reads every part of an endpoint", () => {
    const create = notes.endpoints[2];
    expect(create.request).toEqual({ method: "POST", path: "/notes", params: [] });
    expect(create.input).toEqual([
      { name: "title", optional: false },
      { name: "body", optional: false },
    ]);
    expect(create.action).toEqual({ kind: "create", model: "Note", byId: false });
    expect(create.set).toEqual([{ field: "owner", value: "current user" }]);
    expect(create.hook).toEqual({ timing: "after", action: "create" });
    expect(create.returns).toEqual({ kind: "model", model: "Note" });
  });

  it("reads ids, denial, optional inputs and return types", () => {
    const [list, get, , update, del] = notes.endpoints;
    expect(list.action.kind).toBe("list");
    expect(list.returns).toEqual({ kind: "list", model: "Note" });
    expect(get.request.params).toEqual(["id"]);
    expect(get.action.byId).toBe(true);
    expect(get.whenDenied).toEqual({ status: 404, message: "Note not found" });
    expect(update.input).toEqual([
      { name: "title", optional: true },
      { name: "body", optional: true },
    ]);
    expect(del.returns).toEqual({ kind: "nothing" });
  });

  it("remembers line numbers", () => {
    expect(notes.app.line).toBe(21);
    expect(notes.models[1].line).toBe(38);
  });
});

describe("permissions", () => {
  const withPermission = (line: string) => `${valid}permissions {\n  ${line}\n}\n`;

  it("reads `any`", () => {
    const f = parse(withPermission("user can read any User"));
    expect(f.permissions[0].scope).toEqual({ kind: "any" });
  });

  it("reads a permission with no scope, so the checker can reject it", () => {
    const f = parse(withPermission("user can read User"));
    expect(f.permissions[0].scope).toEqual({ kind: "unscoped" });
  });

  it("rejects `any` together with `where`", () => {
    expect(errorOf(withPermission("user can read any User where owner is current user")).message).toMatch(/cannot be used together/);
  });

  it("rejects an unknown action", () => {
    expect(errorOf(withPermission("user can fly User")).message).toMatch(/Unknown action "fly"/);
  });
});

describe("errors", () => {
  it("rejects an empty file", () => {
    expect(errorOf("// nothing here\n").message).toMatch(/file is empty/);
  });

  it("rejects a file with no version", () => {
    expect(errorOf("app A {\n}\n").message).toMatch(/must start with its version/);
  });

  it("rejects a version newer than the compiler", () => {
    const e = errorOf("hubi 9.0\n");
    expect(e.line).toBe(1);
    expect(e.message).toMatch(/Update Hubi/);
  });

  it("rejects a file with no app", () => {
    expect(errorOf("hubi 0.1\nmodel User {\n  id: uuid\n}\n").message).toMatch(/no "app" block/);
  });

  it("rejects an unclosed block and points at where it opened", () => {
    const e = errorOf("hubi 0.1\napp A {\n  database: postgres\n");
    expect(e.line).toBe(2);
    expect(e.message).toMatch(/never closed/);
  });

  it("rejects an unknown field rule", () => {
    expect(errorOf(valid.replace("primary key", "shiny")).message).toMatch(/Unknown rule "shiny"/);
  });

  it("rejects an unknown field type", () => {
    expect(errorOf(valid.replace("uuid", "banana")).message).toMatch(/Unknown type "banana"/);
  });

  it("rejects a field that is both required and optional", () => {
    expect(errorOf(valid.replace("primary key", "required, optional")).message).toMatch(/Pick one/);
  });

  it("rejects unsupported database and login", () => {
    expect(errorOf(valid.replace("postgres", "mongodb")).message).toMatch(/only supports "database: postgres"/);
    expect(errorOf(valid.replace("jwt", "basic")).message).toMatch(/only supports "login: jwt"/);
  });

  it("rejects an endpoint that is missing a part", () => {
    const e = errorOf(`${valid}endpoint Ping {\n  description: "x"\n  request: GET /ping\n  access: logged in\n  returns: nothing\n}\n`);
    expect(e.message).toMatch(/missing "action"/);
  });

  it("rejects an unknown or repeated endpoint line", () => {
    const ep = (extra: string) => `${valid}endpoint Ping {\n  description: "x"\n${extra}\n}\n`;
    expect(errorOf(ep("  colour: blue")).message).toMatch(/Unknown line in endpoint Ping/);
    expect(errorOf(ep('  description: "y"')).message).toMatch(/written twice/);
  });

  it("rejects `by id` on create and list", () => {
    const ep = `${valid}endpoint Ping {\n  description: "x"\n  request: POST /x\n  access: logged in\n  action: create User by id\n  returns: nothing\n}\n`;
    expect(errorOf(ep).message).toMatch(/cannot say "by id"/);
  });

  it("rejects duplicate models", () => {
    expect(errorOf(`${valid}model User {\n  id: uuid\n}\n`).message).toMatch(/already defined on line 7/);
  });

  it("reports the right line number", () => {
    const e = errorOf(valid.replace("id: uuid, primary key", "id: banana"));
    expect(e.line).toBe(8);
  });
});

describe("comments and layout", () => {
  it("ignores comments, blank lines and Windows line endings", () => {
    const messy = valid.replace(/\n/g, "\r\n").replace("model User {", "// hello\r\n\r\nmodel User { // trailing");
    expect(parse(messy).models).toHaveLength(1);
  });

  it("keeps // inside a quoted description", () => {
    const f = parse(
      `${valid}endpoint Ping {\n  description: "see http://x.y"\n  request: GET /ping\n  access: logged in\n  action: list User\n  returns: list of User\n}\n`,
    );
    expect(f.endpoints[0].description).toBe("see http://x.y");
  });
});
