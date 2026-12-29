import { readFileSync, writeFileSync } from "node:fs";

function upstream(value) {
  if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error("Expected a stable GhostPDL version");
  const parts = value.split(".").map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error("Invalid GhostPDL version");
  return parts;
}

export function nextPackageVersion(current, target, version) {
  const [major, minor, patch] = upstream(current);
  const [nextMajor, nextMinor, nextPatch] = upstream(target);
  const match = /^(\d+\.\d+)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/.exec(version);
  if (!match || match[1] !== `${major}.${minor}`) {
    throw new Error("Package version must follow the current GhostPDL release line");
  }

  const lineChange = nextMajor - major || nextMinor - minor;
  if ((lineChange || nextPatch - patch) <= 0) throw new Error("Expected a newer GhostPDL release");
  const npmPatch = lineChange ? nextPatch : Math.max(nextPatch, Number(match[2]) + 1);
  if (!Number.isSafeInteger(npmPatch)) throw new Error("Invalid npm patch");
  return `${nextMajor}.${nextMinor}.${npmPatch}${match[3] ? "-0" : ""}`;
}

// Only the package and the two root lockfile versions should change.
export function versionedManifests(read, chooseVersion) {
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  const root = lock.packages[""];
  if (pkg.version !== lock.version || pkg.version !== root.version) {
    throw new Error("Package and lockfile versions disagree");
  }
  const version = chooseVersion(pkg.version);
  pkg.version = lock.version = root.version = version;
  return { "package.json": pkg, "package-lock.json": lock };
}

// Use the same transformation to prepare the PR and to check the merged files.
export function updatedManifests(read, target) {
  return versionedManifests(read, current =>
    nextPackageVersion(read("ghostpdl.version").trim(), target, current));
}

if (import.meta.main) {
  const target = process.argv[2];
  const files = updatedManifests(path => readFileSync(path, "utf8"), target);
  for (const [path, manifest] of Object.entries(files)) {
    writeFileSync(path, JSON.stringify(manifest, null, 2) + "\n");
  }
  console.log(files["package.json"].version);
}
