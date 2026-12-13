import { build } from "vite";
import { writeFile } from "node:fs/promises";
const result = await build({
  build: {
    write: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
const js = bundle.output.find((x) => x.type === "chunk").code;
const css = bundle.output.find((x) => x.fileName.endsWith(".css")).source;
await writeFile(
  "LetLetter.html",
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LetLetter · Operations Hub</title><style>body{margin:0}' +
    css +
    '</style><div id="root"></div><script type="module">' +
    js.replaceAll("</script", "<\\/script") +
    "</script></html>",
);
