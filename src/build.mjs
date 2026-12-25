import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
fs.mkdirSync(DIST, { recursive: true });

// 1. Bundle MCP server to single-file CJS
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/server.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: path.join(DIST, "server.cjs"),
});

// 2. Bundle UI script to IIFE string
const uiBuild = await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui/app.ts")],
  bundle: true,
  platform: "browser",
  target: "es2022",
  format: "iife",
  minify: true,
  write: false,
});
const jsCode = uiBuild.outputFiles[0].text;
const cssCode = fs.readFileSync(path.join(ROOT, "src/ui/styles.css"), "utf8");

// 3. Produce single-file MCP App HTML (ui://household-finance/dashboard.html)
const mcpHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Household Finance Workbench</title>
<style>${cssCode}</style>
</head>
<body>
<div id="root"></div>
<script>${jsCode}</script>
</body>
</html>`;
fs.writeFileSync(path.join(DIST, "app.html"), mcpHtml, "utf8");

console.log(
  `Built dist/server.cjs (${(fs.statSync(path.join(DIST, "server.cjs")).size / 1024).toFixed(1)} KB), ` +
  `dist/app.html (${(fs.statSync(path.join(DIST, "app.html")).size / 1024).toFixed(1)} KB)`
);
