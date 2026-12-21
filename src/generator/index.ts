// Turns a checked Hubi file into a NestJS project (a list of files).

import { check, formatDiagnostics } from "../checker";
import { HubiFile } from "../parser";
import { VERSION } from "../version";
import { stamp } from "./fingerprint";
import { modelModule } from "./model";
import { prismaSchema } from "./prisma";
import { projectFiles } from "./project";
import { GeneratedFile } from "./util";

export { GenerateError } from "./util";
export type { GeneratedFile, Warning } from "./util";
export { checkStamp, readStamp, sha256 } from "./fingerprint";
export { lintHookFile } from "./leaks";
export { verifyProject, writeProject } from "./write";
export type { WriteReport } from "./write";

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
 * Every generated file gets a fingerprint header. Hook files do not.
 */
export function generate(file: HubiFile): GeneratedFile[] {
  const problems = check(file);
  if (problems.length > 0) throw new CheckFailedError(formatDiagnostics(problems));

  const modules = file.models
    .map((model) => ({ model, endpoints: file.endpoints.filter((e) => e.action.model === model.name) }))
    .filter((m) => m.endpoints.length > 0)
    .map((m) => modelModule(file, m.model, m.endpoints));

  const files: GeneratedFile[] = [
    ...projectFiles(file, modules),
    { path: "prisma/schema.prisma", content: prismaSchema(file) },
    ...modules.flatMap((m) => m.files),
  ];

  return files.map((f) => (f.custom ? f : { ...f, content: stamp(f.path, f.content, VERSION) }));
}
