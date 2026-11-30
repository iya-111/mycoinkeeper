import { createHash } from "node:crypto";
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const output = fileURLToPath(new URL("../dist", import.meta.url));
const sqlite = fileURLToPath(new URL("../node_modules/@sqlite.org/sqlite-wasm/dist/", import.meta.url));
await rm(output, { recursive: true, force: true });
await cp("public", output, { recursive: true });
await cp(".build", output, { recursive: true });
await cp(sqlite, output + "/sqlite", {
  recursive: true,
  filter: (path) => path === sqlite.replace(/\/$/, "")
    || path === sqlite || /\.(?:m?js|wasm)$/.test(path),
});
for (const path of ["sqlite/index.mjs", "sqlite/sqlite3.wasm"]) await readFile(output + "/" + path);

const assets = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => (entry.parentPath + "/" + entry.name).slice(output.length + 1))
  .sort();
const template = await readFile("scripts/sw-template.js", "utf8");
const hash = createHash("sha256").update(template);
for (const asset of assets) {
  hash.update(JSON.stringify(asset));
  hash.update(createHash("sha256").update(await readFile(output + "/" + asset)).digest());
}
const worker = template.replace("__CACHE_VERSION__", JSON.stringify(hash.digest("hex")))
  .replace("__ASSETS__", JSON.stringify(assets));
await writeFile(output + "/sw.js", worker);
