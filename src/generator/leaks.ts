// Warns about obvious memory-leak patterns in hook files (<name>.custom.ts).
//
// Generated code never has these. Hook files are written by people, so this is
// where they could sneak in. This is a quick scan for the obvious cases, not a
// proof: leaks that only show up while the app runs still need monitoring.

export interface LeakWarning {
  line: number; // 1-based
  message: string;
}

const RULES: { test: RegExp; message: string }[] = [
  {
    // let items = [];   const seen = new Map();   (at the top of the file)
    test: /^(?:export\s+)?(?:const|let|var)\s+\w+(?:\s*:\s*[^=]+)?\s*=\s*(?:\[\s*\]|new\s+(?:Map|Set)\b)/,
    message:
      "A list or map at the top of the file lives as long as the server and can grow with every request. Keep that data in the database instead.",
  },
  {
    // private seen = new Map();   items: string[] = [];   (a property of the class)
    test: /^ {2}(?:(?:private|protected|public|static|readonly)\s+)*\w+(?:\s*:\s*[^=(]+)?\s*=\s*(?:\[\s*\]|new\s+(?:Map|Set)\b)/,
    message:
      "A list or map kept on the class lives as long as the server and can grow with every request. Keep that data in the database instead.",
  },
  {
    test: /\.(?:on|once|addListener|prependListener)\(|\baddEventListener\(/,
    message: "This adds an event listener. If it runs on each request, listeners pile up. Add it once, or remove it when done.",
  },
  {
    test: /\bsetInterval\(/,
    message: "This starts a repeating timer. If it runs on each request, timers pile up. Start it once and clear it on shutdown.",
  },
  {
    test: /\bcache\w*\s*(?:\[[^\]]+\]\s*=(?!=)|\.set\()/i,
    message: "This writes to a cache. Give a cache a size limit and an expiry, or it grows forever.",
  },
];

export function lintHookFile(content: string): LeakWarning[] {
  const warnings: LeakWarning[] = [];
  content.replace(/\r\n/g, "\n").split("\n").forEach((raw, i) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
    for (const rule of RULES) {
      if (rule.test.test(raw)) {
        warnings.push({ line: i + 1, message: rule.message });
        break; // one warning per line is enough
      }
    }
  });
  return warnings;
}
