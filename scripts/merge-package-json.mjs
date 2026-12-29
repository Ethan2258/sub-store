// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

// Resolves a package.json conflict during `git merge` key by key instead of
// line by line: a key only one side changed takes that side's value, and a
// dependency both sides bumped takes the higher version. Exits with 1 and
// leaves the conflict alone when that does not settle it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const numbers = (range) =>
  typeof range === "string" ? /^[~^]?(\d+)\.(\d+)\.(\d+)$/.exec(range.trim())?.slice(1).map(Number) : undefined;

export function mergeKeys(base, ours, theirs, path = []) {
  const merged = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const [b, o, t] = [base?.[key], ours[key], theirs[key]];
    const value = pick(b, o, t, [...path, key]);
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

function pick(b, o, t, path) {
  if (same(o, t) || same(b, o)) return t;
  if (same(b, t)) return o;
  if (isObject(o) && isObject(t)) return mergeKeys(isObject(b) ? b : {}, o, t, path);
  // The release tag is built from upstream's version.
  if (path.length === 1 && path[0] === "version") return t;
  // We dropped a dependency that upstream only bumped.
  if (o === undefined) return undefined;
  const [vo, vt] = [numbers(o), numbers(t)];
  if (vo && vt) {
    const i = [0, 1, 2].find((n) => vo[n] !== vt[n]);
    return i === undefined || vo[i] > vt[i] ? o : t;
  }
  throw new Error(`package.json: ${path.join(".")} was changed to ${o} here and ${t} upstream`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stage = (n) => JSON.parse(execFileSync("git", ["show", `:${n}:package.json`], { encoding: "utf8" }));
  try {
    const merged = mergeKeys(stage(1), stage(2), stage(3));
    writeFileSync("package.json", `${JSON.stringify(merged, null, 2)}\n`);
    JSON.parse(readFileSync("package.json", "utf8"));
  } catch (error) {
    console.error(String(error.message ?? error));
    process.exit(1);
  }
}
