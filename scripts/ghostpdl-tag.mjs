import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { updatedManifests } from "./ghostpdl-version.mjs";

export function planTag(branch, git) {
  const read = (ref, path) => git("show", `${ref}:${path}`);
  const target = read("HEAD", "ghostpdl.version").trim();
  if (branch !== `deps/ghostpdl-${target}`) throw new Error("Unexpected update branch");

  const expected = updatedManifests(path => read("HEAD^1", path), target);
  const paths = git("diff", "--no-renames", "--name-only", "HEAD^1", "HEAD").trim().split("\n");
  if (!isDeepStrictEqual(paths.sort(), ["ghostpdl", "ghostpdl.version", ...Object.keys(expected)].sort())) {
    throw new Error("Expected only the submodule, version file and npm manifests");
  }
  for (const [path, manifest] of Object.entries(expected)) {
    if (!isDeepStrictEqual(JSON.parse(read("HEAD", path)), manifest)) {
      throw new Error(`Unexpected change to ${path}`);
    }
  }

  const ref = `refs/tags/ghostpdl-${target}`;
  const rows = git("ls-remote", "--exit-code", "https://github.com/ArtifexSoftware/ghostpdl.git",
    ref, `${ref}^{}`).trim().split("\n");
  const refs = new Map(rows.map(row => row.split("\t").reverse()));
  const sha = refs.get(`${ref}^{}`) ?? refs.get(ref);
  if (!sha || git("ls-tree", "HEAD", "ghostpdl").trim() !== `160000 commit ${sha}\tghostpdl`) {
    throw new Error("Submodule does not match the upstream release tag");
  }
  return `v${expected["package.json"].version}`;
}

if (import.meta.main) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  console.log(`tag=${planTag(process.env.GITHUB_HEAD_REF, git)}`);
}
