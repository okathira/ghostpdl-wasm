import { readFile } from "node:fs/promises";
import process from "node:process";
import test from "node:test";
import { PNG } from "pngjs";
import { defaultImageSide, defaultPages } from "./pdf-fixtures.mjs";
import { profileLargePdf } from "./pdf-workloads.mjs";
import { runChromePdfWorkload } from "./chrome-pdf-workloads.mjs";

const [runtime, pageArg = String(defaultPages), sideArg = String(defaultImageSide), ...extra] = process.argv.slice(2);
if (!["node", "chrome"].includes(runtime) || extra.length) {
  throw new Error("Usage: node test/profile-pdf-workload.mjs node|chrome [pages] [image-side]");
}
const options = { pages: Number(pageArg), side: Number(sideArg) };

test(`large PDF rewrite and redraw in ${runtime}`, { timeout: 120_000 }, async (t) => {
  if (runtime === "chrome") {
    const result = await runChromePdfWorkload(t, options);
    t.diagnostic(JSON.stringify(result));
    return;
  }

  const rssBeforeBytes = process.memoryUsage.rss();
  const { default: load } = await import("@okathira/ghostpdl-wasm");
  const wasmModule = await WebAssembly.compile(await readFile(new URL("../dist/gs.wasm", import.meta.url)));
  const result = await profileLargePdf(load, (bytes) => PNG.sync.read(Buffer.from(bytes)), wasmModule, options);
  const rssAfterBytes = process.memoryUsage.rss();
  const lifetimeMaxRssKiB = process.resourceUsage().maxRSS;
  t.diagnostic(JSON.stringify({ node: process.version, ...result, rssBeforeBytes, rssAfterBytes, lifetimeMaxRssKiB }));
});
