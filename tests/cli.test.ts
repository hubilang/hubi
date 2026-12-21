import { describe, expect, it } from "vitest";
import { run } from "../src/cli";
import { VERSION } from "../src/index";

describe("cli", () => {
  it("reads the version from package.json", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("exits 0 for --version", () => {
    expect(run(["--version"])).toBe(0);
  });

  it("exits 1 for an unknown command", () => {
    expect(run(["nonsense"])).toBe(1);
  });
});
