<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="hubi-brand/svg/hubi-wordmark-white.svg">
    <img src="hubi-brand/svg/hubi-wordmark.svg" alt="Hubi" width="220">
  </picture>
</p>

<p align="center"><strong>AI writes your backend. Hubi proves it's safe.</strong></p>

<p align="center">
  <a href="https://github.com/hubilang/hubi/actions/workflows/test.yml"><img src="https://github.com/hubilang/hubi/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-Apache--2.0-blue.svg" alt="Apache-2.0"></a>
</p>

Hubi (Somali for "make sure, verify") is an open-source language for AI-written backend code.

You, or your AI, write a small `.hubi` file that describes your data, your permissions and your endpoints. The Hubi compiler checks that the permission rules really hold. If they do, it writes a plain, readable **NestJS** project that your team reads and deploys as usual. If they don't, the build fails and tells you exactly which endpoint is unsafe and which line fixes it.

Hubi sells safety, not speed. The output is ordinary NestJS, so it runs at ordinary NestJS speed.

> **Status: early, pre-release.** The compiler works end to end (parse, check, generate, `hubi init`, `hubi build`) but version 0.1.0 is not released yet. The `hubi-lang` package on npm is a placeholder, so `npx hubi-lang` does not run the compiler yet. For now, [run it from source](#quick-start). The syntax may still change before 0.1.0.

---

## Contents

- [Why](#why)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [A first look at a `.hubi` file](#a-first-look-at-a-hubi-file)
- [The language](#the-language)
- [What the checker proves](#what-the-checker-proves)
- [What Hubi generates](#what-hubi-generates)
- [Custom code: hook files](#custom-code-hook-files)
- [Commands](#commands)
- [What Hubi does not do](#what-hubi-does-not-do)
- [Roadmap](#roadmap)
- [Development](#development)
- [Licence](#licence)

---

## Why

AI can write a whole backend in minutes. The usual bug it writes is also the most dangerous one: an endpoint that loads a record by id and never checks who owns it, so any logged-in user can read, change or delete anyone else's data. That code compiles, passes a happy-path test, and looks fine in review.

Hubi takes that class of bug out of the hands of whoever (or whatever) writes the code:

- The rules live in one short file that anyone can read out loud.
- A checker, not a person, confirms every endpoint follows the rules.
- The generated NestJS enforces the same rules in the same way for every endpoint, so there is no endpoint where somebody forgot.

The checker does not care who wrote the file. AI, you or a teammate: same rules, same checks.

## How it works

1. **Ask.** Tell your AI what you want: "a notes API where each user only sees their own notes."
2. **Write.** The AI writes a small Hubi file: models, permissions, endpoints.
3. **Check.** `hubi build` reads the file and checks the rules. If any endpoint could reach another user's data, the build fails with a plain-English message. The AI fixes it and tries again.
4. **Output.** Once it passes, Hubi writes normal NestJS: controllers, services, request validation, a Prisma schema, JWT login checks and CASL permissions.

```
notes.hubi  ──►  parser  ──►  checker  ──►  generator  ──►  NestJS project
 (you/AI)       reads        proves the     writes plain      (you read it
                the file     rules hold     readable code      and deploy it)
```

If the checker finds a problem, nothing is generated.

## Quick start

Hubi is not on npm as a working package yet, so run it from source. You need **Node 20 or newer**.

```
git clone https://github.com/hubilang/hubi.git
cd hubi
npm install
npm run build
```

Create the starter project and build it:

```
node dist/cli.js init my-api
cd my-api
node ../dist/cli.js build
```

(Run `npm link` in the Hubi folder if you want a plain `hubi` command instead of `node dist/cli.js`.)

You should see:

```
✓ notes.hubi passes the ownership check (5 endpoints).
✓ Wrote 22 files to generated/
  Created your hook file: src/note/note.custom.ts

Next: open generated/README.md to run it.
```

`generated/` is a complete NestJS project. Its own `README.md` says how to run it (it needs a Postgres database and a `JWT_SECRET`).

### Try to break the rule

Open `notes.hubi` and remove the owner condition from the `read` permission:

```diff
-  user can read   Note where owner is current user
+  user can read   Note
```

Run `hubi build` again. It stops and writes nothing:

```
✗ notes.hubi does not pass: 2 problems.

✗ ListMyNotes (line 66): "user can read Note" (line 55) has no owner condition, so any logged-in user could read any note.
  Fix: user can read Note where owner is current user
  Or, if that's really what you want, write: user can read any Note

✗ GetNote (line 76): "user can read Note" (line 55) has no owner condition, so any logged-in user could read any note.
  Fix: user can read Note where owner is current user
  Or, if that's really what you want, write: user can read any Note

Nothing was generated.
```

Every message says which endpoint, why it is unsafe, and the exact line that fixes it.

## A first look at a `.hubi` file

This is the heart of [`examples/notes.hubi`](examples/notes.hubi), the notes API that `hubi init` creates:

```text
hubi 0.1

app NotesApi {
  database: postgres
  login:    jwt
  users:    User
}

model User {
  id:        uuid,     primary key
  email:     text,     required, unique
  createdAt: datetime, set when created
}

model Note {
  id:        uuid,     primary key
  title:     text,     required, max length 200
  body:      text,     optional
  owner:     User,     required
  createdAt: datetime, set when created
  updatedAt: datetime, set when updated
}

permissions {
  user can create Note where owner is current user
  user can read   Note where owner is current user
  user can update Note where owner is current user
  user can delete Note where owner is current user
}

endpoint GetNote {
  description: "Return one note by its id."
  request:     GET /notes/{id}
  access:      logged in
  action:      read Note by id
  when denied: 404 "Note not found"
  returns:     Note
}
```

Read the permissions out loud: "a user can read a Note where the owner is the current user." That is the whole rule, and the checker holds every endpoint to it.

## The language

The design rules behind the syntax:

- **Readable over short.** Plain words, not symbols. Anyone should be able to read a file out loud.
- **One way to write each thing.** No aliases, no shortcuts.
- **Nothing hidden.** Every field says `required` or `optional`. Every endpoint says who can use it.
- **Every endpoint has the same parts**, so they all look alike.
- **Blocks use braces**, not indentation.
- **Every file starts with its version** (`hubi 0.1`), so newer compilers can still read older files.

Comments start with `//`.

### File layout

A file has these parts. Write them in this order:

| Part | What it is |
|---|---|
| `hubi 0.1` | The language version the file was written for. Must be the first line. |
| `app` | Database, login method and which model holds the users. Exactly one. |
| `model` blocks | The data, in a style close to Prisma. |
| `permissions` | Who can do what to which thing, in a style close to CASL. One block. |
| `endpoint` blocks | What the API offers. |

New kinds of rules in later versions (for example "a payment can't go through twice") will get their own section instead of bending an existing one.

### `app`

```text
app NotesApi {
  database: postgres
  login:    jwt
  users:    User
}
```

Version 0.1 supports `postgres` and `jwt` only. `users` names the model that holds your users. "User" in a permission means any logged-in user of that model, and "current user" means the one making the request.

### `model`

Every line is `name: type, rules...`.

```text
model Note {
  id:        uuid,     primary key
  title:     text,     required, max length 200
  body:      text,     optional
  owner:     User,     required
  updatedAt: datetime, set when updated
}
```

**Types:** `uuid`, `text`, `datetime`, or the name of another model (a reference, like `owner: User`).

**Rules**, comma separated after the type:

| Rule | Meaning |
|---|---|
| `primary key` | The model's id. Give every model one, because Prisma needs it. |
| `required` / `optional` | Whether the field must have a value. Pick one. |
| `unique` | No two rows share this value. |
| `max length N` | Text length limit. |
| `set when created` | Filled in automatically when the row is created. |
| `set when updated` | Filled in automatically every time the row changes. |

A model **has an owner** when it has a field called `owner` that points at the app's user model. Ownership is what the checker protects.

### `permissions`

One sentence per line:

```text
permissions {
  user can create Note where owner is current user
  user can read   Note where owner is current user
  user can update Note where owner is current user
  user can delete Note where owner is current user
}
```

- **Actions:** `create`, `read`, `update`, `delete`. A `list` endpoint uses the `read` permission.
- **`where owner is current user`** limits the permission to the user's own records.
- **`any`** gives access to every record, and you have to write it on purpose: `user can read any Note`. Hubi never assumes it.
- The only subject in version 0.1 is `user`. Roles such as `admin` come later and will use the same sentence shape (`admin can read any Note`).

### `endpoint`

Every endpoint has the same parts. Write them in this order:

```text
endpoint UpdateNote {
  description: "Change the title or body of one of your notes."
  request:     PATCH /notes/{id}
  access:      logged in
  input:       title (optional), body (optional)
  action:      update Note by id
  when denied: 404 "Note not found"
  returns:     Note
}
```

| Part | Required | Meaning |
|---|---|---|
| `description` | yes | A sentence in double quotes. It becomes a comment in the generated code. |
| `request` | yes | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`, then the path. `{id}` marks the record id. |
| `access` | yes | `logged in` is the only value in 0.1. |
| `input` | no | The fields a caller may send, comma separated. `(optional)` marks one as optional. Anything not listed is rejected. |
| `action` | yes | `list`, `create`, `read`, `update` or `delete`, then the model. Add `by id` for one record: `read Note by id`. |
| `when denied` | no | The answer when a request is not allowed, for example `404 "Note not found"`. |
| `set` | no | `owner to current user`. Required on a `create` that the permission limits to the user's own records. |
| `hook` | no | `after create`, `before update`, and so on. See [hook files](#custom-code-hook-files). |
| `returns` | yes | `Note`, `list of Note`, or `nothing`. |

**Why `when denied: 404`?** A request for someone else's note gets exactly the same answer as a request for a note that does not exist. Nobody can find out which ids exist by guessing.

## What the checker proves

Version 1 proves one rule: **a user can only reach their own data.**

The build fails when:

1. **An endpoint's action has no matching permission.** For example `DeleteNote` exists but nothing says who can delete a note.
2. **A permission on a model with an owner has no owner condition and doesn't say `any`.** For example `user can read Note`.
3. **A `create` endpoint doesn't `set` the owner to `current user`**, when its permission requires it.

It also fails on a few related mistakes that would break the same rule:

- An endpoint lists `owner` as `input`, so a caller could create or hand over a record in someone else's name.
- A permission says `where owner is current user` on a model that has no `owner` field.
- A permission or endpoint names a model that doesn't exist, or the `users` model is missing.
- A permission uses a subject other than `user` (roles are not in 0.1).

Models without an owner (a `Tag` model, say) still need a permission for each action an endpoint uses. The suggested fix is `any`, because access to every record has to be written on purpose.

The checker works on `.hubi` files. It does not check hand-written NestJS.

## What Hubi generates

`hubi build` writes a complete NestJS project. For the notes example that is 22 files:

```
generated/
  package.json  tsconfig.json  .env.example  .gitignore  README.md
  prisma/schema.prisma
  src/
    main.ts  app.module.ts
    auth/       JWT login check: guard, strategy, current-user decorator
    casl/       your permissions block, as CASL rules
    prisma/     database service
    note/       one folder per model that has endpoints
      note.controller.ts   routes, from your `request:` lines
      note.service.ts      permission checks and database calls
      note.module.ts
      note.custom.ts       your hook file (created once)
      dto/                 what each endpoint accepts
```

The output is plain, readable NestJS on **Prisma (PostgreSQL)**, **JWT with Passport** and **CASL**.

### How the rules are enforced at run time

The generated service asks CASL before every database action:

- **List:** the query is filtered to the records the user may read (`accessibleBy`).
- **Read, update, delete:** the record is loaded and tested with `ability.can(...)`. Missing and not-yours get the same answer.
- **Create:** the owner is taken from `set:` (never from the request body), then the new record is tested.
- **Input:** a global validation pipe rejects any field the endpoint did not list as `input`, so a caller cannot sneak in `ownerId`.

### Fingerprints

Every generated file starts with a header saying Hubi wrote it, which Hubi version, and a hash of the rest of the file:

```ts
// Generated by Hubi 0.0.3. Do not edit by hand: change the .hubi file and build again.
// hubi:sha256:<hash>
```

If someone edits a generated file by hand, the hash no longer matches and `hubi build` warns:

```
! src/note/note.service.ts: this file was edited by hand, it's not verified any more. Hubi replaced it with a fresh copy.
```

The `.hubi` file stays the source of truth. Generated NestJS is output, like a build folder.

### No memory leaks by default

Generated code never keeps module-level lists or maps that grow with each request, never adds event listeners per request, and never uses a cache without a limit. Hook files are scanned for the obvious versions of these patterns (see below).

### Logging in

The generated app **checks** JWTs: every endpoint needs `Authorization: Bearer <token>`, signed with your `JWT_SECRET`, where `sub` is the id of a user row. It does **not** issue tokens yet (sign up and log in are not generated), because the `User` model in the example has no password field. Issue tokens from your own auth service for now.

## Custom code: hook files

Some logic Hubi can't know about: sending an email, calling Stripe. Add a `hook:` line to the endpoint:

```text
endpoint CreateNote {
  ...
  action:      create Note
  set:         owner to current user
  hook:        after create
  ...
}
```

Hubi creates `src/note/note.custom.ts` **once** and **never overwrites it**:

```ts
@Injectable()
export class NoteCustom {
  async afterCreateNote(user: AuthUser, note: Note): Promise<void> {
    // Your code goes here. For example: send an email, or call another service.
  }
}
```

- The permission check always runs **before** your code.
- A hook cannot change what is saved or returned. `before` hooks get a read-only copy of the data, and a hook's return value is ignored.
- If you add a hook to the `.hubi` file later, `hubi build` tells you the exact method to paste into the existing file.
- Each build scans hook files for obvious leak patterns: lists or maps kept at the top of the file or on the class, event listeners, timers, and writes to a cache. It prints a warning with the line number.

## Commands

```
hubi init [folder]                    create notes.hubi, a starter notes API
hubi build [file.hubi] [--out dir]    check the rules and write the NestJS project
hubi --version
hubi --help
```

**`hubi init [folder]`** creates `notes.hubi` in the current folder (or in `folder`). It never overwrites an existing file.

**`hubi build`** reads the `.hubi` file (if you don't name one, it uses the only `.hubi` file in the folder), checks it, and writes the project to `generated/` (or `--out dir`).

- If the rules don't hold, nothing is written and the exit code is 1.
- Generated files are replaced on each build. A file that was edited by hand gets a warning first.
- Hook files are created once and kept.
- It refuses to write into a folder that has files Hubi didn't generate (for example your own `package.json`). Pick an empty folder with `--out`.

## What Hubi does not do

Hubi is honest about its limits:

- **It proves one rule.** Ownership only. It does not prove your business logic is right, that your validation is complete, or that an endpoint is useful.
- **Hook code is yours.** The permission check runs first, but code you write inside a hook can do anything, including reading other data. Hubi only warns about obvious leak patterns; it does not prove hooks are safe. Leaks that only show up while the app runs still need monitoring tools.
- **It only checks Hubi files.** Hand-written NestJS next to the generated code is not checked. (Scanning existing NestJS is on the roadmap.)
- **Hand edits are detected, not prevented.** A fingerprint mismatch warns you; it cannot stop someone editing a file.
- **Limited in 0.1:** PostgreSQL, Prisma, JWT and NestJS only; `access: logged in` only; the single subject `user`; no token issuing; a model can't point at the same other model twice; `input` can't take a field that points at another model.

## Roadmap

**Phase 1 (now): compiler MVP.** Parser, ownership checker, NestJS generator, hook files, fingerprints, `hubi init`, `hubi build` and CI are in place. Still to do before 0.1.0: a second example, polish, and the release itself.

**Later:**

- An MCP server so AI tools can check and build Hubi files directly
- `hubi import`: AI rewrites existing NestJS into Hubi, one module at a time
- `hubi check`: scan existing NestJS for security holes
- Roles in permissions (admin, member, teams)
- More rule types, each in its own section (for example "a payment can't go through twice")
- MongoDB support
- A full VS Code extension for `.hubi` files (syntax colours; a first version with the file icon is in [`vscode-extension/`](vscode-extension))
- A paid hosted service on top of the free language

## Development

You need Node 20 or newer.

```
npm install
npm run build     # compile TypeScript into dist/
npm test          # run the tests
```

```
src/
  parser/       reads .hubi files into a syntax tree
  checker/      proves the rules hold
  generator/    writes the NestJS project (schema, services, hooks, fingerprints)
  commands/     hubi init and hubi build
  cli.ts        the hubi command
examples/       notes.hubi, the reference for the syntax
tests/
vscode-extension/   file icon and language registration for VS Code
hubi-brand/         logo and brand files
```

Tests run on every pull request in GitHub Actions: on Node 20, 22 and 24 on Linux and Node 22 on Windows, plus a job that generates the notes API, installs it and type-checks it.

Ground rules for contributions:

- Keep dependencies permissive (MIT, Apache-2.0, BSD, ISC) and keep their notices.
- Keep version 1 small. If something belongs to a later phase, note it under "Later" instead of building it.
- Follow semantic versioning. Every release will be noted in `CHANGELOG.md` (it starts with 0.1.0).
- Commit messages are short, plain English, present tense: `Add parser for model blocks`.

## Licence

Hubi is licensed under the [Apache License 2.0](LICENSE).

The projects Hubi generates depend on open-source packages (NestJS, Prisma, CASL, Passport and others), all under permissive licences. Their notices stay with those packages when you install them.
