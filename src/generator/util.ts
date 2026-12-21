// Small helpers shared by the generator files.

export interface GeneratedFile {
  /** Path inside the generated project, with forward slashes. */
  path: string;
  content: string;
  /**
   * Set on hook files (<name>.custom.ts). Those belong to the user: Hubi creates
   * them once and never overwrites them, and they carry no fingerprint.
   */
  custom?: { hooks: { method: string; stub: string }[] };
}

/** Something `hubi build` wants the user to know about. */
export interface Warning {
  path: string;
  message: string;
}

/** Raised when a Hubi file is valid but asks for something 0.1 cannot generate yet. */
export class GenerateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerateError";
  }
}

export const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** "TodoItem" becomes "todo-item". */
export const kebab = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

export function plural(s: string): string {
  if (/[^aeiou]y$/i.test(s)) return s.slice(0, -1) + "ies";
  if (/(s|x|ch|sh)$/i.test(s)) return s + "es";
  return s + "s";
}

/** A single-quoted TypeScript string. */
export function q(s: string): string {
  return `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/** Collects `import` lines so each file only imports what it uses. */
export class Imports {
  private readonly modules = new Map<string, Set<string>>();

  add(from: string, ...names: string[]): void {
    const set = this.modules.get(from) ?? new Set<string>();
    names.forEach((n) => set.add(n));
    this.modules.set(from, set);
  }

  render(): string {
    const isRelative = (m: string) => m.startsWith(".");
    return [...this.modules.keys()]
      .sort((a, b) => Number(isRelative(a)) - Number(isRelative(b)) || a.localeCompare(b))
      .map((m) => `import { ${[...this.modules.get(m)!].sort().join(", ")} } from '${m}';`)
      .join("\n");
  }
}
