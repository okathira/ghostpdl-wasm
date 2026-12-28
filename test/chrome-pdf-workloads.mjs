import { openChromePage } from "./chrome-helpers.mjs";

export async function runChromePdfWorkload(t, largeOptions) {
  const page = await openChromePage(t, ["pdf-fixtures", "pdf-workloads"].map((name) => [
    `/${name}.mjs`, { contentType: "text/javascript", path: `test/${name}.mjs` },
  ]));
  return page.evaluate(async (largeOptions) => {
    const { default: load } = await import("/gs.js");
    const { checkJapanesePdf, profileLargePdf } = await import("/pdf-workloads.mjs");

    async function decodePng(bytes) {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      try {
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, width, height);
      } finally {
        bitmap.close();
      }
    }

    if (largeOptions) {
      const response = await fetch("/gs.wasm");
      if (!response.ok) throw new Error(`Failed to fetch gs.wasm: ${response.status}`);
      const wasmModule = await WebAssembly.compileStreaming(response);
      return profileLargePdf(load, decodePng, wasmModule, largeOptions);
    }
    await checkJapanesePdf(load, decodePng);
  }, largeOptions);
}
