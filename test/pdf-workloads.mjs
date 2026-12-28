import { japanesePdf, japaneseText, largePdf } from "./pdf-fixtures.mjs";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function assertPdf(bytes) {
  check(new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-", "Expected pdfwrite to output a PDF");
}

async function convert(load, source, device, output, { options = [], wasmModule, metrics } = {}) {
  const started = performance.now();
  const messages = [];
  const config = {
    print: (line) => messages.push(line),
    printErr: (line) => messages.push(line),
  };
  let memory;
  const gs = await new Promise((resolve, reject) => {
    if (wasmModule) {
      config.instantiateWasm = (imports, receiveInstance) => {
        // Chrome limits synchronous instantiation of large WASM modules on the main thread.
        WebAssembly.instantiate(wasmModule, imports).then((instance) => {
          memory = Object.values(instance.exports).find((value) => value instanceof WebAssembly.Memory);
          receiveInstance(instance, wasmModule);
        }).catch(reject);
        return {};
      };
    }
    load(config).then(resolve, reject);
  });
  const initializedBytes = memory?.buffer.byteLength;
  gs.FS.writeFile("input.pdf", source);
  const beforeCallMainBytes = memory?.buffer.byteLength;
  const status = gs.callMain([
    "-dBATCH", "-dNOPAUSE", `-sDEVICE=${device}`, ...options, `-sOutputFile=${output}`, "input.pdf",
  ]);
  check(status === 0, `${device} exited with status ${status}\n${messages.join("\n")}`);
  if (metrics) {
    check(memory, `${device}: no exported WebAssembly.Memory found`);
    metrics.push({
      device,
      initializedBytes,
      beforeCallMainBytes,
      afterCallMainBytes: memory.buffer.byteLength,
      elapsedMs: Math.round(performance.now() - started),
    });
  }
  return gs.FS;
}

function darkPixels({ width, data }, x, y, w, h) {
  let count = 0;
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      if (data[4 * (row * width + col)] < 100) count++;
    }
  }
  return count;
}

function checkJapaneseRaster(raster, stage) {
  check(raster.width === 180 && raster.height === 72, `${stage}: expected a 180 × 72 page`);
  const dark = (x, y, w, h) => darkPixels(raster, x, y, w, h);
  // Probe wide bands around the bundled fallback's strokes at 72 dpi.
  // The open regions and side strokes distinguish the intended shapes from tofu.
  check(dark(16, 31, 40, 9) >= 45 && dark(16, 15, 40, 16) === 0 &&
    dark(16, 40, 40, 20) === 0, `${stage}: expected one horizontal stroke for U+4E00`);
  check(dark(68, 20, 40, 10) >= 40 && dark(68, 45, 40, 12) >= 55 &&
    dark(68, 30, 40, 15) === 0, `${stage}: expected two separated strokes for U+4E8C`);
  check([18, 32, 47].every((y) => dark(133, y, 14, 9) >= 20) &&
    [25, 41].every((y) => dark(124, y, 8, 7) >= 10 &&
      dark(146, y, 8, 7) >= 10 && dark(133, y, 14, 7) === 0),
  `${stage}: expected the three bars and two open counters of U+65E5`);
  check(dark(0, 0, 180, 72) === [16, 68, 120].reduce((sum, x) => sum + dark(x, 15, 40, 45), 0),
    `${stage}: unexpected dark pixels outside the three glyph positions`);
}

export async function checkJapanesePdf(load, decodePng) {
  const source = japanesePdf();
  const written = await convert(load, source, "pdfwrite", "copy.pdf");
  const copy = written.readFile("copy.pdf");
  assertPdf(copy);
  for (const [stage, bytes] of [["source", source], ["pdfwrite output", copy]]) {
    const rendered = await convert(load, bytes, "png16m", "page.png", { options: ["-r72"] });
    checkJapaneseRaster(await decodePng(rendered.readFile("page.png")), stage);
    const extracted = await convert(load, bytes, "txtwrite", "page.txt", { options: ["-dTextFormat=3"] });
    const text = new TextDecoder().decode(extracted.readFile("page.txt")).trim();
    check(text === japaneseText, `${stage}: unexpected extracted text ${JSON.stringify(text)}`);
  }
}

function checkLargeRaster({ data, width, height }, index) {
  const label = `Page ${index + 1}`;
  check(width === 144 && height === 144, `${label}: expected a 144 × 144 page`);
  const pixel = (x, y) => data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3);
  function isGray(x, y, low, high) {
    const [r, g, b] = pixel(x, y);
    return r >= low && r <= high && r === g && r === b;
  }
  for (const y of [32, 72, 120]) {
    check(isGray(30, y, 24, 104) && isGray(114, y, 152, 232),
      `${label}: expected the two halves of the grayscale image`);
  }
  const rightEdge = 8 + 8 * (index + 1);
  const isBlue = (x) => pixel(x, 12).every((value, channel) => value === [0, 0, 255][channel]);
  check(isBlue(9) && isBlue(rightEdge - 1) && isGray(rightEdge, 12, 255, 255),
    `${label}: unexpected page marker`);
  check(isGray(4, 72, 255, 255), `${label}: expected a white margin`);
}

export async function profileLargePdf(load, decodePng, wasmModule, { pages, side }) {
  const source = largePdf(pages, side);
  const metrics = [];
  const written = await convert(load, source, "pdfwrite", "copy.pdf", {
    options: ["-dAutoFilterGrayImages=false", "-dGrayImageFilter=/FlateEncode"],
    wasmModule,
    metrics,
  });
  const copy = written.readFile("copy.pdf");
  assertPdf(copy);
  const rendered = await convert(load, copy, "png16m", "page-%03d.png", {
    options: ["-r72"],
    wasmModule,
    metrics,
  });
  const names = rendered.readdir("/").filter((name) => /^page-\d+\.png$/.test(name)).sort();
  check(names.length === pages, `Expected ${pages} rendered pages, got ${names.length}`);
  for (const [index, name] of names.entries()) {
    checkLargeRaster(await decodePng(rendered.readFile(name)), index);
  }
  return { pages, side, inputBytes: source.length, rewrittenBytes: copy.length, stages: metrics };
}
