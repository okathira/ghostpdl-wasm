import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { isPrerelease } from "./release-tag.mjs";

export function isPublished(metadata, { name, version }, integrity, tag) {
  const prerelease = isPrerelease(tag, version);
  if (metadata.name !== name || !integrity) throw new Error("Missing or invalid release metadata");
  const entry = metadata.versions?.[version];
  if (!entry) return false;
  if (entry.dist?.integrity !== integrity) {
    throw new Error("Public tarball differs from the staged tarball");
  }
  const tags = metadata["dist-tags"];
  if (prerelease) {
    if (tags?.latest === version) throw new Error("Prerelease unexpectedly tagged latest");
    return tags?.next === version;
  }
  return tags?.latest === version;
}

if (import.meta.main) {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const url = `https://registry.npmjs.org/${pkg.name.replace("/", "%2f")}`;
  const deadline = Date.now() + 30 * 60_000;
  while (true) {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Registry returned HTTP ${response.status}`);
    if (isPublished(await response.json(), pkg, process.env.EXPECTED_INTEGRITY, process.env.GITHUB_REF_NAME)) {
      console.log(`Verified ${pkg.name}@${pkg.version} on npm`);
      break;
    }
    if (Date.now() >= deadline) {
      throw new Error("Still waiting for npm approval. After approval, re-run failed jobs only.");
    }
    await sleep(30_000);
  }
}
