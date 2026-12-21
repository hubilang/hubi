// hubi init [folder]
//
// Creates notes.hubi, a small notes API where every user can only reach their
// own notes, so a new user can see Hubi work in a few minutes.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Io, parseArgs } from "./io";

const FILE = "notes.hubi";

/** The starter file is the same notes.hubi the project ships as its example. */
const TEMPLATE = join(__dirname, "..", "..", "examples", "notes.hubi");

export function initCommand(args: string[], io: Io): number {
  const parsed = parseArgs(args, []);
  if (typeof parsed === "string" || parsed.positional.length > 1) {
    io.err(`✗ ${typeof parsed === "string" ? parsed : "hubi init takes one folder at most."}`);
    io.err("Usage: hubi init [folder]");
    return 1;
  }

  const folder = parsed.positional[0] ?? ".";
  const dir = resolve(io.cwd, folder);
  const target = join(dir, FILE);
  const shown = folder === "." ? FILE : join(folder, FILE);

  if (existsSync(target)) {
    io.err(`✗ ${shown} already exists. Hubi will not overwrite it.`);
    return 1;
  }

  mkdirSync(dir, { recursive: true });
  writeFileSync(target, readFileSync(TEMPLATE, "utf8").replace(/\r\n/g, "\n"), "utf8");

  const cd = folder === "." ? "" : `cd ${folder}\n  `;
  io.out(`✓ Created ${shown}: a notes API where each user can only reach their own notes.`);
  io.out(`
Next:
  ${cd}hubi build        (with npx: npx hubi-lang build)
  checks the rules and writes a NestJS project to generated/

Then try to break the rule. In ${FILE}, change
  user can read   Note where owner is current user
to
  user can read   Note
and run hubi build again. It will stop and tell you how to fix it.`);
  return 0;
}
