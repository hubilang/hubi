// hubi build [file.hubi] [--out folder]
//
// Reads a .hubi file, checks the ownership rule, and writes the NestJS project.
// If anything is unsafe, nothing is written.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { check, formatDiagnostics } from "../checker";
import { GenerateError, generate, readStamp, writeProject } from "../generator";
import { HubiParseError, parse } from "../parser";
import { Io, parseArgs } from "./io";

const DEFAULT_OUT = "generated";

export function buildCommand(args: string[], io: Io): number {
  const parsed = parseArgs(args, ["out"]);
  if (typeof parsed === "string") {
    io.err(`✗ ${parsed}`);
    io.err("Usage: hubi build [file.hubi] [--out folder]");
    return 1;
  }
  if (parsed.positional.length > 1) {
    io.err("✗ hubi build takes one file at most.");
    io.err("Usage: hubi build [file.hubi] [--out folder]");
    return 1;
  }

  // ─── Find the file ───────────────────────────────────────
  let name = parsed.positional[0];
  if (!name) {
    const found = readdirSync(io.cwd).filter((f) => f.endsWith(".hubi")).sort();
    if (found.length === 0) {
      io.err("✗ No .hubi file in this folder.");
      io.err("  Run `hubi init` to create one, or say which file: hubi build path/to/file.hubi");
      return 1;
    }
    if (found.length > 1) {
      io.err(`✗ This folder has more than one .hubi file: ${found.join(", ")}`);
      io.err(`  Say which one: hubi build ${found[0]}`);
      return 1;
    }
    name = found[0];
  }
  const path = resolve(io.cwd, name);
  if (!existsSync(path)) {
    io.err(`✗ ${name}: file not found.`);
    return 1;
  }

  // ─── Read and check ──────────────────────────────────────
  let file;
  try {
    file = parse(readFileSync(path, "utf8"));
  } catch (e) {
    if (e instanceof HubiParseError) {
      io.err(`✗ ${name}: ${e.message}`);
      return 1;
    }
    throw e;
  }

  const problems = check(file);
  if (problems.length > 0) {
    io.err(`✗ ${name} does not pass: ${problems.length} ${problems.length === 1 ? "problem" : "problems"}.\n`);
    io.err(formatDiagnostics(problems));
    io.err("\nNothing was generated.");
    return 1;
  }

  // ─── Generate ────────────────────────────────────────────
  let files;
  try {
    files = generate(file);
  } catch (e) {
    if (e instanceof GenerateError) {
      io.err(`✗ ${name}: ${e.message}`);
      io.err("Nothing was generated.");
      return 1;
    }
    throw e;
  }

  const outName = parsed.options.out ?? DEFAULT_OUT;
  const out = resolve(io.cwd, outName);

  // Never write over files Hubi did not make (for example your own package.json).
  const foreign = files.filter((f) => {
    if (f.custom) return false;
    const target = join(out, f.path);
    return existsSync(target) && readStamp(f.path, readFileSync(target, "utf8")) === undefined;
  });
  if (foreign.length > 0) {
    io.err(`✗ ${outName} already has files that Hubi did not generate, so it will not write there:`);
    for (const f of foreign) io.err(`    ${f.path}`);
    io.err("  Pick an empty folder with --out <folder>, or move those files away.");
    return 1;
  }

  const report = writeProject(files, out);

  // ─── Report ──────────────────────────────────────────────
  const n = file.endpoints.length;
  io.out(`✓ ${name} passes the ownership check (${n} ${n === 1 ? "endpoint" : "endpoints"}).`);
  io.out(`✓ Wrote ${report.written.length} files to ${outName}/`);
  for (const p of report.created) io.out(`  Created your hook file: ${p}`);
  for (const p of report.kept) io.out(`  Kept your hook file: ${p}`);
  for (const w of report.warnings) io.out(`! ${w.path}: ${w.message}`);
  io.out(`\nNext: open ${outName}/README.md to run it.`);
  return 0;
}
