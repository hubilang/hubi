/** Where a command reads from and prints to. Tests swap this for a fake. */
export interface Io {
  out(line: string): void;
  err(line: string): void;
  /** The folder relative paths are resolved against. */
  cwd: string;
}

export function defaultIo(): Io {
  return {
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    cwd: process.cwd(),
  };
}

export interface ParsedArgs {
  positional: string[];
  options: Record<string, string>;
}

/**
 * Splits arguments into plain words and `--name value` options.
 * `known` lists the options that take a value. Anything else starting with
 * "-" is an error, returned as a message.
 */
export function parseArgs(args: string[], known: string[]): ParsedArgs | string {
  const positional: string[] = [];
  const options: Record<string, string> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }
    const [flag, inline] = arg.split(/=(.*)/s);
    const name = flag.replace(/^--?/, "");
    if (!known.includes(name)) return `Unknown option "${arg}".`;
    const value = inline ?? args[++i];
    if (value === undefined || value.startsWith("-")) return `Option "${flag}" needs a value, for example: ${flag} generated`;
    options[name] = value;
  }
  return { positional, options };
}
