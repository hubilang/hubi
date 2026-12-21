// Turns a checked Hubi file into a NestJS project (a list of files).

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { check, formatDiagnostics } from "../checker";
import { HubiFile } from "../parser";
import { modelModule } from "./model";
import { prismaSchema } from "./prisma";
import { projectFiles } from "./project";
import { GeneratedFile } from "./util";

export { GenerateError } from "./util";
export type { GeneratedFile } from "./util";

/** Thrown when the file breaks the ownership rule. Nothing is generated. */
export class CheckFailedError extends Error {
  constructor(public readonly report: string) {
    super(report);
    this.name = "CheckFailedError";
  }
}

/**
 * Generates the NestJS project for a Hubi file.
 * It runs the checker first: unsafe files never produce code.
 */
export function generate(file: HubiFile): GeneratedFile[] {
  const problems = check(file);
  if (problems.length > 0) throw new CheckFailedError(formatDiagnostics(problems));

  const modules = file.models
    .map((model) => ({ model, endpoints: file.endpoints.filter((e) => e.action.model === model.name) }))
    .filter((m) => m.endpoints.length > 0)
    .map((m) => modelModule(file, m.model, m.endpoints));

  return [
    ...projectFiles(file, modules),
    { path: "prisma/schema.prisma", content: prismaSchema(file) },
    ...modules.flatMap((m) => m.files),
  ];
}

/** Writes generated files into a folder, replacing files with the same name. */
export function writeProject(files: GeneratedFile[], outDir: string): void {
  for (const f of files) {
    const target = join(outDir, f.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, f.content, "utf8");
  }
}
