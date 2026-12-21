// Writing the generated project to disk, and checking what is already there.
//
//   - Generated files are replaced. If one was edited by hand, Hubi says so first.
//   - Hook files (<name>.custom.ts) are created once and never overwritten.
//   - Hook files are scanned for obvious memory-leak patterns every time.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkStamp } from "./fingerprint";
import { lintHookFile } from "./leaks";
import { GeneratedFile, Warning } from "./util";

export interface WriteReport {
  /** Generated files that were written. */
  written: string[];
  /** Hook files created for the first time. */
  created: string[];
  /** Hook files that already existed and were left alone. */
  kept: string[];
  warnings: Warning[];
}

const EDITED = "this file was edited by hand, it's not verified any more.";

/**
 * Looks at generated files already in `dir` and warns about any whose
 * fingerprint no longer matches. Writes nothing.
 */
export function verifyProject(files: GeneratedFile[], dir: string): Warning[] {
  const warnings: Warning[] = [];
  for (const f of files) {
    if (f.custom) continue; // hook files belong to the user
    const target = join(dir, f.path);
    if (!existsSync(target)) continue;
    if (checkStamp(f.path, readFileSync(target, "utf8")) !== "ok") {
      warnings.push({ path: f.path, message: EDITED });
    }
  }
  return warnings;
}

export function writeProject(files: GeneratedFile[], dir: string): WriteReport {
  const report: WriteReport = { written: [], created: [], kept: [], warnings: [] };

  // Hand edits are about to be replaced, so say so before they are gone.
  for (const w of verifyProject(files, dir)) {
    report.warnings.push({ path: w.path, message: `${w.message} Hubi replaced it with a fresh copy.` });
  }

  for (const f of files) {
    const target = join(dir, f.path);

    if (!f.custom) {
      put(target, f.content);
      report.written.push(f.path);
      continue;
    }

    // A hook file: never overwrite.
    let text = f.content;
    if (existsSync(target)) {
      text = readFileSync(target, "utf8");
      report.kept.push(f.path);
      // The .hubi file may have gained a hook since the file was created.
      for (const hook of f.custom.hooks) {
        if (!new RegExp(`\\b${hook.method}\\s*\\(`).test(text)) {
          report.warnings.push({
            path: f.path,
            message: `${hook.method} is missing. Hubi never edits this file, so add this method to the class:\n${hook.stub}`,
          });
        }
      }
    } else {
      put(target, f.content);
      report.created.push(f.path);
    }

    for (const leak of lintHookFile(text)) {
      report.warnings.push({ path: f.path, message: `line ${leak.line}: ${leak.message}` });
    }
  }

  return report;
}

function put(target: string, content: string): void {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, "utf8");
}
