import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { check, formatDiagnostics } from "../src/checker";
import { parse } from "../src/parser";

const notes = readFileSync(join(__dirname, "..", "examples", "notes.hubi"), "utf8").replace(/\r\n/g, "\n");

/** Changes one piece of notes.hubi (it must exist), then checks the result. */
function diagnose(from: string, to: string) {
  if (!notes.includes(from)) throw new Error(`test setup: notes.hubi has no "${from}"`);
  return check(parse(notes.replace(from, to)));
}

const READ = "  user can read   Note where owner is current user";
const SET = "  set:         owner to current user\n";

describe("the notes example", () => {
  it("passes with no problems", () => {
    expect(check(parse(notes))).toEqual([]);
  });
});

describe("rule 1: every endpoint action needs a permission", () => {
  it("fails when there is no delete permission", () => {
    const d = diagnose("  user can delete Note where owner is current user\n", "");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({
      code: "no-permission",
      endpoint: "DeleteNote",
      fix: "user can delete Note where owner is current user",
    });
  });

  it("uses the read permission for list", () => {
    const d = diagnose(READ + "\n", "");
    expect(d.map((x) => [x.code, x.endpoint]).sort()).toEqual([
      ["no-permission", "GetNote"],
      ["no-permission", "ListMyNotes"],
    ]);
  });
});

describe("rule 2: a permission on an owned model needs an owner condition or `any`", () => {
  it("fails, once per endpoint that uses the permission", () => {
    const d = diagnose(READ, "  user can read   Note");
    expect(d.map((x) => [x.code, x.endpoint]).sort()).toEqual([
      ["no-owner-condition", "GetNote"],
      ["no-owner-condition", "ListMyNotes"],
    ]);
  });

  it("explains why it is unsafe and gives the exact fix", () => {
    const text = formatDiagnostics(diagnose(READ, "  user can read   Note"));
    expect(text).toContain("✗ GetNote");
    expect(text).toContain("any logged-in user could read any note");
    expect(text).toContain("Fix: user can read Note where owner is current user");
    expect(text).toContain("write: user can read any Note");
  });

  it("passes when `any` is written on purpose", () => {
    expect(diagnose(READ, "  user can read   any Note")).toEqual([]);
  });

  it("still reports a permission that no endpoint uses yet", () => {
    const d = diagnose(READ, "  user can read   Note");
    const lonely = check(parse(notes.replace(READ, "  user can read   Note").replace(/endpoint (ListMyNotes|GetNote) \{[\s\S]*?\n\}\n/g, "")));
    expect(d.length).toBeGreaterThan(0);
    expect(lonely).toHaveLength(1);
    expect(lonely[0].endpoint).toBeUndefined();
  });
});

describe("rule 3: a create must set the owner to the current user", () => {
  it("fails when the set line is missing", () => {
    const d = diagnose(SET, "");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ code: "owner-not-set", endpoint: "CreateNote" });
    expect(d[0].fix).toContain("set:         owner to current user");
  });

  it("does not ask for it when creating is open to `any`", () => {
    const d = diagnose("  user can create Note where owner is current user", "  user can create any Note");
    expect(d.filter((x) => x.code === "owner-not-set")).toEqual([]);
  });
});

describe("the caller must not choose the owner", () => {
  it("fails when create lets the caller send owner", () => {
    const d = diagnose("input:       title, body\n", "input:       title, body, owner\n");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ code: "owner-in-input", endpoint: "CreateNote" });
    expect(d[0].fix).toContain("input: title, body");
  });

  it("fails when update lets the caller send owner", () => {
    const d = diagnose("input:       title (optional), body (optional)", "input:       title (optional), owner (optional)");
    expect(d).toMatchObject([{ code: "owner-in-input", endpoint: "UpdateNote" }]);
  });
});

describe("other mistakes the checker catches", () => {
  it("rejects `where owner` on a model with no owner field", () => {
    const d = diagnose("  owner:     User,     required", "  author:    User,     required");
    expect(d.every((x) => x.code === "owner-field-missing")).toBe(true);
    expect(d).toHaveLength(4);
  });

  it("rejects an endpoint on a model that does not exist", () => {
    const d = diagnose("action:      list Note", "action:      list Notez");
    expect(d[0]).toMatchObject({ code: "unknown-model", endpoint: "ListMyNotes" });
  });

  it("rejects a permission on a model that does not exist", () => {
    const d = diagnose(READ, "  user can read   Notez");
    expect(d.map((x) => x.code)).toContain("unknown-model");
  });

  it("rejects a subject other than user", () => {
    const d = diagnose(READ, "  admin can read   Note where owner is current user");
    expect(d.map((x) => x.code)).toContain("unknown-subject");
  });

  it("rejects an app whose users model is missing", () => {
    const d = diagnose("users:    User", "users:    Person");
    expect(d.map((x) => x.code)).toContain("users-model-missing");
  });
});

describe("models without an owner", () => {
  const extra = `
model Tag {
  id:   uuid, primary key
  name: text, required
}

endpoint ListTags {
  description: "Return every tag."
  request:     GET /tags
  access:      logged in
  action:      list Tag
  returns:     list of Tag
}
`;

  it("need a permission too, and the fix says `any`", () => {
    const d = check(parse(notes + extra));
    expect(d).toMatchObject([{ code: "no-permission", endpoint: "ListTags", fix: "user can read any Tag" }]);
  });

  it("pass once `any` is written", () => {
    const withPermission = (notes + extra).replace("permissions {", "permissions {\n  user can read any Tag");
    expect(check(parse(withPermission))).toEqual([]);
  });
});

describe("formatDiagnostics", () => {
  it("separates problems with a blank line", () => {
    const text = formatDiagnostics(diagnose(READ, "  user can read   Note"));
    expect(text.split("\n\n")).toHaveLength(2);
  });
});
