import { readFileSync } from "node:fs";

// Convert the Render Blueprint's header list for tags that predate public/_headers.
// Fail if the list departs from its path/name/value format.
const blueprint = readFileSync("render.yaml", "utf8").replace(/^ *#[^\n]*\n?/gm, "");
const entries = blueprint.match(/^ {4}headers: *\n((?: {6}[^\n]*(?:\n|$)| *\n)+)/m)?.[1];
const rule = /^ {6}- path: (\/\S+)\n {8}name: ([\w-]+)\n {8}value: (.+)$/gm;
if (!entries?.trim() || entries.replace(rule, "").trim()) {
  throw new Error("Expected path, name and value entries in the render.yaml header list");
}

const paths = new Map();
for (const [, path, name, scalar] of entries.matchAll(rule)) {
  const value = scalar.startsWith('"') ? JSON.parse(scalar) : scalar;
  const headers = paths.get(path) ?? [];
  headers.push(`  ${name}: ${value}`);
  paths.set(path, headers);
}
process.stdout.write(`${Array.from(paths, ([path, headers]) => [path, ...headers].join("\n")).join("\n\n")}\n`);
