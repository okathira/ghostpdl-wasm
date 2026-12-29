import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { updatedManifests, versionedManifests } from "./ghostpdl-version.mjs";

function packageRelease(current, target, upstream) {
  const [major, minor] = upstream.split(".").map(Number);
  const line = `${major}.${minor}`;
  const match = /^(\d+\.\d+)\.(0|[1-9]\d*)(?:-(0|[1-9]\d*))?$/.exec(current);
  if (!match || match[1] !== line) throw new Error("Unexpected current release line or version");

  // Follow npm patch, prepatch and prerelease without running npm in the tag job.
  const patch = Number(match[2]);
  const pre = match[3];
  const stable = `${line}.${pre === undefined ? patch + 1 : patch}`;
  const next = `${line}.${patch + 1}-0`;
  const candidates = [stable, next];
  if (pre !== undefined) candidates.push(`${stable}-${Number(pre) + 1}`);
  if (!candidates.includes(target) || !target.split(/[.-]/).every(n => Number.isSafeInteger(Number(n)))) {
    throw new Error("Expected a patch, prepatch or prerelease bump on the current release line");
  }
  return target;
}

function verifyUpstream(git, target) {
  const ref = `refs/tags/ghostpdl-${target}`;
  const rows = git("ls-remote", "--exit-code", "https://github.com/ArtifexSoftware/ghostpdl.git",
    ref, `${ref}^{}`).trim().split("\n");
  const refs = new Map(rows.map(row => row.split("\t").reverse()));
  const sha = refs.get(`${ref}^{}`) ?? refs.get(ref);
  if (!sha || git("ls-tree", "HEAD", "ghostpdl").trim() !== `160000 commit ${sha}\tghostpdl`) {
    throw new Error("Submodule does not match the upstream release tag");
  }
}

export function planTag(branch, git) {
  const before = path => git("show", `HEAD^1:${path}`);
  const after = path => git("show", `HEAD:${path}`);
  const upstream = after("ghostpdl.version").trim();
  const update = branch === `deps/ghostpdl-${upstream}`;
  if (!update && !branch.startsWith("release/")) throw new Error("Unexpected release branch");

  const expected = update
    ? updatedManifests(before, upstream)
    : versionedManifests(before, current => packageRelease(current, branch.slice("release/".length), upstream));
  const allowed = Object.keys(expected);
  if (update) allowed.push("ghostpdl", "ghostpdl.version");
  const paths = git("diff", "--no-renames", "--name-only", "-z", "HEAD^1", "HEAD").split("\0").slice(0, -1);
  if (!isDeepStrictEqual(paths.sort(), allowed.sort()) ||
      git("diff", "--no-renames", "--summary", "HEAD^1", "HEAD")) {
    throw new Error(`Expected only content changes to ${allowed.join(", ")}`);
  }
  for (const [path, manifest] of Object.entries(expected)) {
    if (!isDeepStrictEqual(JSON.parse(after(path)), manifest)) {
      throw new Error(`Unexpected change to ${path}`);
    }
  }
  if (update) verifyUpstream(git, upstream);
  return `v${expected["package.json"].version}`;
}

if (import.meta.main) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  console.log(`tag=${planTag(process.env.GITHUB_HEAD_REF, git)}`);
}
