import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeKeys } from "../scripts/merge-package-json.mjs";

const base = { version: "1.0.0", scripts: { dev: "vite" }, dependencies: { a: "^1.0.0", b: "^1.0.0", c: "^1.0.0" } };

test("each side keeps the keys only it changed", () => {
  const ours = { ...base, license: "GPL-3.0-only", scripts: { dev: "vite --host 127.0.0.1", mine: "x" } };
  const theirs = { ...base, version: "1.1.0", dependencies: { ...base.dependencies, d: "^4.0.0" } };
  assert.deepEqual(mergeKeys(base, ours, theirs), {
    version: "1.1.0",
    license: "GPL-3.0-only",
    scripts: { dev: "vite --host 127.0.0.1", mine: "x" },
    dependencies: { a: "^1.0.0", b: "^1.0.0", c: "^1.0.0", d: "^4.0.0" },
  });
});

test("a dependency bumped on both sides takes the higher version", () => {
  const ours = { ...base, dependencies: { a: "^7.3.0", b: "^1.2.0", c: "^1.0.0" } };
  const theirs = { ...base, dependencies: { a: "^3.2.11", b: "^1.10.0", c: "^1.0.0" } };
  assert.deepEqual(mergeKeys(base, ours, theirs).dependencies, { a: "^7.3.0", b: "^1.10.0", c: "^1.0.0" });
});

test("a dependency removed on either side stays removed", () => {
  const ours = { ...base, dependencies: { b: "^1.0.0", c: "^1.0.0" } };
  const theirs = { ...base, dependencies: { a: "^1.1.0", b: "^1.0.0" } };
  assert.deepEqual(mergeKeys(base, ours, theirs).dependencies, { b: "^1.0.0" });
});

test("a script changed differently on both sides is left to a person", () => {
  const ours = { ...base, scripts: { dev: "vite --host 127.0.0.1" } };
  const theirs = { ...base, scripts: { dev: "vite --port 1" } };
  assert.throws(() => mergeKeys(base, ours, theirs), /scripts\.dev/);
});
