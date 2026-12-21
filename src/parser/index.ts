import { readFileSync } from "node:fs";
import { HubiFile } from "./ast";
import { parse } from "./parser";

export * from "./ast";
export { parse, HubiParseError, SUPPORTED_VERSION } from "./parser";

/** Reads a .hubi file from disk and parses it. */
export function parseFile(path: string): HubiFile {
  return parse(readFileSync(path, "utf8"));
}
