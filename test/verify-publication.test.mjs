import assert from "node:assert/strict";
import test from "node:test";
import { isPublished } from "../scripts/verify-publication.mjs";

const pkg = { name: "@example/wasm", version: "10.8.1-1" };
const tag = `v${pkg.version}`;
const entry = { dist: { integrity: "sha512-expected" } };
const metadata = {
  name: pkg.name,
  versions: { [pkg.version]: entry },
  "dist-tags": { latest: "1.1.0", next: pkg.version },
};

test("only the approved tarball on the intended channel passes", () => {
  const check = changes => isPublished({ ...metadata, ...changes }, pkg, entry.dist.integrity, tag);
  assert.equal(check({ versions: {} }), false);
  assert.equal(check({ "dist-tags": { latest: "1.1.0", next: "1.1.0-0" } }), false);
  assert.equal(check({}), true);
  assert.throws(() => check({ "dist-tags": { next: pkg.version, latest: pkg.version } }), /latest/);
  assert.throws(() => check({ name: "another-package" }), /metadata/);
  assert.throws(() => isPublished(metadata, pkg, "", tag), /metadata/);
  assert.throws(() => isPublished(metadata, pkg, "sha512-other", tag), /tarball/);
  assert.throws(() => isPublished(metadata, pkg, entry.dist.integrity, "v1.1.0"), /Expected tag/);
});

test("stable releases require latest", () => {
  const stable = { ...pkg, version: "10.8.1" };
  const check = tags => isPublished({
    name: pkg.name,
    versions: { [stable.version]: entry },
    "dist-tags": tags,
  }, stable, entry.dist.integrity, `v${stable.version}`);
  assert.equal(check({ next: stable.version }), false);
  assert.equal(check({ latest: stable.version }), true);
});
