# Hubi — Project Plan

*Last updated: 20 December 2026*

## What Hubi is

Hubi (Somali for "make sure / verify") is an open-source language for AI-written backend code.

The AI (or a person) writes a small Hubi file describing the data, the endpoints and the rules. The Hubi compiler checks that the rules really hold, then outputs plain, readable NestJS that the team reads and deploys as usual.

- **The pitch:** Keep your stack. Get proofs for free.
- **What it sells:** safety, not speed. The output runs at normal NestJS speed, because it *is* normal NestJS.
- **Who it helps:** developers shipping AI-written backends, and the users of those apps, whose data stays private.

---

## Decisions made

| Area | Decision |
|---|---|
| Name | Hubi |
| npm package | `hubi-lang` (plain `hubi` is taken). Published, v0.0.2. The command people type is still `hubi` |
| Author (npm) | Mohaji Abdi |
| GitHub | `hubilang` org (`hubi-lang` was taken), repo at github.com/hubilang/hubi |
| Website | `hubi-lang.org` (available, ~$7.98 first year, $14.48/yr after; buy later, turn on auto-renew) |
| Licence | Apache 2.0 |
| Compiler written in | TypeScript, shipped on npm |
| Output | NestJS |
| Database (v1) | Prisma + PostgreSQL |
| Auth (v1) | JWT with Passport |
| Rule proven in v1 | One only: **a user can only see their own data** |
| Custom code | Hook files, created once, never overwritten |
| File extension | `.hubi` (e.g. `notes.hubi`) |
| Syntax | Prisma style for data, CASL style for permissions, plain words over symbols |
| Memory leaks | Never allowed by default in generated code |
| Versioning | Semantic versioning + changelog |
| Business model | Free, open-source language; paid hosted service on top |

---

## How it works

1. **Ask.** The developer tells their AI what they want, e.g. "a notes API where each user only sees their own notes."
2. **Write.** The AI writes a small Hubi file: models, endpoints, rules.
3. **Check.** `hubi build` reads the file and checks the rules. If any endpoint could leak another user's data, the build fails with a clear message. The AI fixes it and tries again.
4. **Output.** Once it passes, Hubi writes normal NestJS: controllers, services, Prisma schema.

The checker doesn't care who wrote the file. AI, you or a teammate: same rules, same checks. It only checks Hubi files, not hand-written NestJS.

### What a Hubi file looks like

*Shape only. Keywords may still change. First full draft: `examples/notes.hubi`.*

```
hubi 0.1

// Data (Prisma style)
model Note {
  id:     uuid, primary key
  title:  text, required
  body:   text, optional
  owner:  User, required
}

// Permissions (CASL style: who can do what to which thing)
permissions {
  user can create Note where owner is current user
  user can read   Note where owner is current user
  user can update Note where owner is current user
  user can delete Note where owner is current user
  // later: admin can read any Note
}

// Endpoints
endpoint GetNote {
  description: "Return one note by its id."
  request:     GET /notes/{id}
  access:      logged in
  action:      read Note by id
  when denied: 404 "Note not found"
  returns:     Note
}
```

### Example error

```
hubi build
✗ GetNote: "user can read Note" has no owner condition,
  so any logged-in user could read any note.
  Fix: user can read Note where owner is current user
  Or, if that's really what you want, write: user can read any Note
```

---

## Syntax decisions

- **Readable over short.** Plain words, not symbols. Every line is `name: value`. One way to write each thing. Nothing hidden: every field says required or optional, every endpoint says who can use it. Every endpoint has the same parts in the same order. This makes it easy for people to read and hard for AI to get wrong.
- **File extension:** `.hubi`. A VS Code extension (colours, icon) comes later.
- **Data in Prisma style.** Models and fields look like what NestJS/Prisma developers already know.
- **Permissions in CASL style.** Who can do what to which thing: "user can read Note where owner is current user", "admin can manage everything". Version 1 only proves the owner rule, but it's written this way so roles (admin, member, teams) slot in later without changing the syntax.
- **CASL in the output.** Hubi may generate real CASL code in the NestJS output; NestJS's own docs use it. CASL is MIT licensed: fine to use and to build paid things on, as long as its copyright notice stays in.
- **The file grows by sections.** Data, permissions and endpoints now. New kinds of rules later (e.g. "a payment can't go through twice") get their own section with their own shape, instead of bending one section to do everything.
- **Related tools to learn from:** CASL (permissions library for JS/TS), ZenStack (Prisma add-on with access rules). Hubi's difference: rules are checked at build time, and the output is plain NestJS.

---

## Memory leaks: never allowed by default

- **Generated code is leak-free by design.** Hubi never writes leak-prone patterns: no global lists that keep growing, no event listeners added on every request, every cache has a size limit.
- **Hook files get warnings.** Custom code is where leaks can sneak in, so Hubi warns on the obvious patterns, e.g. "you're adding to a global list on every request."
- **Runtime leaks are outside Hubi.** Leaks that only show up while the app is running still need monitoring tools.

---

## Version 1 scope

**In:**
- Parser that reads `.hubi` files
- Checker that proves the ownership rule
- Generator that outputs NestJS + Prisma (Postgres) + JWT/Passport
- Hook files for custom code
- Fingerprints on generated files
- `npx hubi-lang init` starter (notes API)
- One full CRUD example

**Out (for now):**
- MongoDB
- Any rule other than ownership
- Other frameworks or auth methods
- Standalone binary

---

## Compiler structure

Three parts:

1. **Parser:** reads Hubi files into a structure the compiler understands.
2. **Checker:** proves the rules hold.
3. **Generator:** writes out the NestJS project.

No low-level work needed. Hubi turns into NestJS, which runs on Node, the same way TypeScript turns into JavaScript.

### Repo layout (starting point)

```
hubi-lang/
  src/
    parser/
    checker/
    generator/
    cli.ts
  examples/
    notes/
  tests/
  CHANGELOG.md
  LICENSE
  README.md
  package.json
```

---

## Custom code and hand edits

**Hook files.** Some logic Hubi won't understand, like sending an email or calling Stripe. Every endpoint gets a hook file, e.g. `notes.custom.ts`. Hubi creates it once and never overwrites it. Hubi still runs the ownership check before the custom code, so custom code can't break the safety.

**Fingerprints.** Every generated file gets a fingerprint in its header. If someone edits generated NestJS by hand, Hubi warns: "this file was edited by hand, it's not verified any more." The Hubi file stays the source of truth. Generated NestJS is output, like a build file.

---

## Versions and releases

- **Semantic versioning:** `MAJOR.MINOR.PATCH`
  - Patch (0.1.**1**): bug fixes
  - Minor (0.**2**.0): new features
  - Major (**1**.0.0): changes that break old code
  - Under 1.0 tells people it's still young and may change.
- **Changelog:** `CHANGELOG.md` in the repo. Every release lists what's new, what's fixed, what broke. Mirror it in GitHub Releases.
- **Version header:** every Hubi file starts with the version it was written for (e.g. `hubi 0.1`), so newer compilers can still read old files.

---

## Open source and contributions

- **Licence:** Apache 2.0. Pick it from GitHub's licence dropdown when creating the repo; don't edit the text. Add `"license": "Apache-2.0"` to `package.json`.
- **Tests on every pull request:** GitHub Actions, free for open source. Failing PRs get a red cross and can't be merged.
- **AI review on demand:** Claude GitHub Action, triggered only when you comment `@claude` on a PR. Uses a token from your Claude subscription (`claude setup-token`) stored as a repo secret. Shares your usage limits, so tag only the PRs that matter.
- **You always click merge yourself.** Nothing merges automatically.

---

## Getting people to use it

- **First five minutes:** one command (`npx hubi-lang init`) creates a working notes API. They run it, try to break the rule, and Hubi stops them with a clear message.
- **Meet people in their AI tools:** a ready-made prompt for Claude, Cursor, etc., plus an MCP server (Phase 2).
- **Migration:** existing projects don't start over (Phase 3).

---

## Website (hubi-lang.org)

**Day one: a single page.**
- The pitch in one line, e.g. "AI writes your backend. Hubi proves it's safe."
- Side by side: a tiny Hubi file on the left, the NestJS it produces on the right
- Install command
- Link to GitHub
- Short getting-started guide

**Later:** full docs, changelog, and a browser playground to try Hubi without installing anything.

---

## Roadmap

### Phase 0: Setup
- [x] Pick the name (Hubi)
- [x] npm account with authenticator 2FA; recovery codes saved
- [x] Link npm to GitHub
- [x] Publish `hubi-lang` placeholder on npm (0.0.1, then 0.0.2 with author added; Apache-2.0 showing)
- [x] Create `hubilang` org on GitHub (`hubi-lang` was taken)
- [x] Create repo `hubilang/hubi`, public, with Apache 2.0 licence and README
- [ ] Add a `repository` field to package.json pointing at the GitHub repo, then publish 0.0.3
- [ ] Buy `hubi-lang.org` (auto-renew on)

### Phase 1: Compiler MVP (estimate: 2–4 weeks with AI)
- [x] Syntax direction: Prisma-style data + CASL-style permissions, plain words
- [x] First draft example: `examples/notes.hubi`
- [x] Update `notes.hubi` to the new shape (owner rules moved into a permissions section)
- [ ] Write a second example (tasks)
- [ ] Parser
- [ ] Checker for the ownership rule
- [ ] Generator: NestJS + Prisma + JWT/Passport
- [ ] Hook files and fingerprints
- [ ] Leak-free generated code; warnings for obvious leak patterns in hook files
- [ ] `npx hubi-lang init` starter
- [ ] Tests + GitHub Actions
- [ ] README, CHANGELOG, release 0.1.0

### Phase 2: MCP server
- [ ] Tools for AI assistants: "check this Hubi file", "build to NestJS"
- [ ] The developer asks for an API as normal; the AI writes Hubi, checks it, fixes errors, hands back NestJS

### Phase 3: Migration (`hubi import`)
- [ ] AI reads existing NestJS and writes matching Hubi files
- [ ] Hubi flags the holes it finds
- [ ] Run the project's existing tests against the new output to confirm behaviour matches
- [ ] One module at a time; the rest stays plain NestJS and runs side by side

### Phase 4: Reverse check (`hubi check`)
- [ ] Scan existing NestJS for security holes, e.g. "this endpoint loads a note but never checks who owns it"
- [ ] Pattern-based flags, not proofs
- [ ] Runtime memory leaks are out of scope; those need live monitoring tools

### Phase 5: Hosted service (money)
- [ ] Teams plug it into their repo; it writes, verifies and outputs NestJS in one go
- [ ] Monthly per-seat pricing
- [ ] Later: support contracts for larger companies

### Later
- MongoDB support
- Roles in permissions (admin, member, teams)
- More rules (e.g. a payment can't go through twice), each as its own section
- VS Code extension for `.hubi` files (colours, icon)
- Other output targets
- Rewrite compiler core in Rust or Go if speed matters
- Single binary for people without Node

---

## Still to decide

- Exact keywords and details of the syntax
- Which rule comes second after ownership
- Hosted service pricing
