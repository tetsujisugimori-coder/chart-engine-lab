import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = new URL("../", import.meta.url);
const types = { html: "text/html", mjs: "text/javascript", js: "text/javascript", css: "text/css" };

export function createChartServer() {
  return createServer(async (request, response) => {
    const pathname = request.url?.split("?")[0] ?? "";
    const path = pathname === "/" ? "index.html" : pathname === "/studio/" ? "studio/index.html" : pathname.slice(1);
    const allowed = /^(?:index\.html|(?:demo|src|research|studio)\/(?:[\w-]+\/)*[\w-]+\.(?:html|mjs|js|css))$/;
    if (request.method !== "GET" || !allowed.test(path)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(new URL(path, root));
      response.writeHead(200, {
        "content-type": types[path.split(".").at(-1)] + "; charset=utf-8",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store"
      }).end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createChartServer().listen(Number(process.env.PORT || 4173), "127.0.0.1", function () {
    console.log(`http://127.0.0.1:${this.address().port}/`);
  });
}
