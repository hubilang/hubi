#!/usr/bin/env node
import { buildCommand } from "./commands/build";
import { initCommand } from "./commands/init";
import { Io, defaultIo } from "./commands/io";
import { VERSION } from "./version";

const HELP = `hubi ${VERSION}: AI writes your backend. Hubi proves it's safe.

Usage: hubi <command>

Commands:
  init [folder]                    create notes.hubi, a starter notes API
  build [file.hubi] [--out dir]    check the rules and write the NestJS project (default folder: generated)

Options:
  -v, --version                    print the version
  -h, --help                       print this help`;

/** Runs one command and returns the exit code (0 means success). */
export function run(args: string[], io: Io = defaultIo()): number {
  const [command, ...rest] = args;

  switch (command) {
    case "--version":
    case "-v":
      io.out(VERSION);
      return 0;
    case undefined:
    case "--help":
    case "-h":
    case "help":
      io.out(HELP);
      return 0;
    case "build":
      return buildCommand(rest, io);
    case "init":
      return initCommand(rest, io);
    default:
      io.err(`✗ Unknown command "${command}".\n`);
      io.err(HELP);
      return 1;
  }
}

if (require.main === module) {
  process.exit(run(process.argv.slice(2)));
}
