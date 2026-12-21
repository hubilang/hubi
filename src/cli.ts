#!/usr/bin/env node
import { VERSION } from "./version";

export function run(args: string[]): number {
  const command = args[0];

  if (command === "--version" || command === "-v") {
    console.log(VERSION);
    return 0;
  }

  console.log(`hubi ${VERSION}`);
  console.log("Usage: hubi <command>");
  console.log("");
  console.log("Commands (coming soon):");
  console.log("  build   check a .hubi file and generate NestJS");
  console.log("  init    create the starter notes API");
  return command === undefined || command === "--help" || command === "-h" ? 0 : 1;
}

if (require.main === module) {
  process.exit(run(process.argv.slice(2)));
}
