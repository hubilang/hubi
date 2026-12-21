// Writes prisma/schema.prisma from the Hubi models.

import { Field, HubiFile, Model } from "../parser";
import { GenerateError, lowerFirst, plural } from "./util";

interface Column {
  name: string;
  type: string;
  attrs: string[];
}

export function primaryKey(model: Model): Field {
  const pk = model.fields.find((f) => f.primaryKey);
  if (!pk) throw new GenerateError(`Model ${model.name} has no primary key. Add "primary key" to its id field.`);
  return pk;
}

/** The Prisma column type for a plain (non-reference) field. */
function scalar(f: Field): { type: string; attrs: string[] } {
  if (f.type.kind !== "scalar") throw new Error("not a scalar field");
  switch (f.type.name) {
    case "uuid":
      return { type: "String", attrs: ["@db.Uuid"] };
    case "text":
      return { type: "String", attrs: f.maxLength ? [`@db.VarChar(${f.maxLength})`] : [] };
    case "datetime":
      return { type: "DateTime", attrs: [] };
  }
}

export function prismaSchema(file: HubiFile): string {
  // Prisma wants both sides of a relation. Work out the far side first.
  const backRelations = new Map<string, { from: string; field: Field }[]>();
  for (const model of file.models) {
    const seen = new Set<string>();
    for (const f of model.fields) {
      if (f.type.kind !== "reference") continue;
      if (seen.has(f.type.model)) {
        throw new GenerateError(`Model ${model.name} points at ${f.type.model} twice. Hubi 0.1 cannot generate that yet.`);
      }
      seen.add(f.type.model);
      const list = backRelations.get(f.type.model) ?? [];
      list.push({ from: model.name, field: f });
      backRelations.set(f.type.model, list);
    }
  }

  const blocks = file.models.map((model) => {
    const cols: Column[] = [];

    for (const f of model.fields) {
      const optional = f.presence === "optional";
      const mark = optional ? "?" : "";

      const ref = f.type;
      if (ref.kind === "reference") {
        const target = file.models.find((m) => m.name === ref.model);
        if (!target) throw new GenerateError(`${model.name}.${f.name} points at a model that does not exist.`);
        const pk = primaryKey(target);
        const key = scalar(pk);
        const fk = `${f.name}Id`;
        cols.push({ name: fk, type: key.type + mark, attrs: [...key.attrs] });
        cols.push({
          name: f.name,
          type: target.name + mark,
          attrs: [`@relation(fields: [${fk}], references: [${pk.name}])`],
        });
        continue;
      }

      const { type, attrs } = scalar(f);
      const all = [...attrs];
      if (f.primaryKey) all.unshift(ref.name === "uuid" ? "@id @default(uuid())" : "@id");
      if (f.unique) all.push("@unique");
      if (f.setWhen === "created") all.push("@default(now())");
      if (f.setWhen === "updated") all.push("@updatedAt");
      cols.push({ name: f.name, type: type + mark, attrs: all });
    }

    for (const back of backRelations.get(model.name) ?? []) {
      cols.push({ name: plural(lowerFirst(back.from)), type: `${back.from}[]`, attrs: [] });
    }

    const nameWidth = Math.max(...cols.map((c) => c.name.length));
    const typeWidth = Math.max(...cols.map((c) => c.type.length));
    const lines = cols.map((c) => `  ${c.name.padEnd(nameWidth)} ${c.attrs.length ? c.type.padEnd(typeWidth) : c.type} ${c.attrs.join(" ")}`.trimEnd());
    return `model ${model.name} {\n${lines.join("\n")}\n}`;
  });

  return [
    `generator client {\n  provider = "prisma-client-js"\n}`,
    `datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}`,
    ...blocks,
  ].join("\n\n") + "\n";
}
