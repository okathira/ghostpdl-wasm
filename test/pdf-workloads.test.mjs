import test from "node:test";
import { PNG } from "pngjs";
import load from "@okathira/ghostpdl-wasm";
import { checkJapanesePdf } from "./pdf-workloads.mjs";

test("substitutes, rewrites, redraws and extracts Japanese text in Node", () =>
  checkJapanesePdf(load, (bytes) => PNG.sync.read(Buffer.from(bytes))));
