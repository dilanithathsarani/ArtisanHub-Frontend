import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let server;
let origin;

before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    appType: "spa",
    logLevel: "silent",
  });
  await server.listen();
  const address = server.httpServer.address();
  origin = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await server?.close();
});

test("direct route visits serve the SPA entry for buyer, seller, and admin paths", async () => {
  const paths = ["/", "/shop", "/orders", "/seller/dashboard", "/admin"];
  const responses = await Promise.all(paths.map(async (path) => ({
    path,
    response: await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(8000) }),
  })));

  for (const { path, response } of responses) {
    assert.equal(response.status, 200, `${path} should return the SPA entry`);
    assert.match(response.headers.get("content-type") || "", /text\/html/);
    const html = await response.text();
    assert.match(html, /id="root"/);
    assert.match(html, /src="\/src\/main\.jsx"/);
  }
});
