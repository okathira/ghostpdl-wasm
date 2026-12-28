import { chromium } from "playwright-core";

export async function openChromePage(t, extraRoutes = []) {
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true });
  t.after(() => browser.close());
  t.diagnostic(`Chrome ${browser.version()}`);

  const page = await browser.newPage();
  const origin = "https://ghostscript.test";
  const routes = new Map([
    ["/", { contentType: "text/html", body: "<!doctype html><title>Ghostscript</title>" }],
    ["/gs.js", { contentType: "text/javascript", path: "dist/gs.js" }],
    ["/gs.wasm", { contentType: "application/wasm", path: "dist/gs.wasm" }],
    ...extraRoutes,
  ]);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const response = url.origin === origin && routes.get(url.pathname);
    return response ? route.fulfill(response) : route.abort();
  });
  await page.goto(origin);
  return page;
}
