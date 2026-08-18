/**
 * Inlines the compiled CSS, the subset fonts and the React bundle into a
 * single self-contained index.html. No CDN, no network at runtime — the
 * page opens from a file:// URL on a plane just as well as from Pages.
 */
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const read = (p) => fs.readFileSync(path.join(here, p), "utf8");

const fonts = read("src/fonts.css");
const css = read("dist/tw.css");
const js = read("dist/app.js").replace(/<\/script/gi, "<\\/script");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revenue Lift Model</title>
<meta name="description" content="Size the annual revenue an underperforming landing page is leaving on the table.">
<meta name="color-scheme" content="dark light">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 32 32%27%3E%3Crect width=%2732%27 height=%2732%27 fill=%27%230A0908%27/%3E%3Cg fill=%27%23CFA349%27%3E%3Crect x=%276%27 y=%2719%27 width=%275%27 height=%278%27/%3E%3Crect x=%2713.5%27 y=%2714%27 width=%275%27 height=%2713%27/%3E%3Crect x=%2721%27 y=%277%27 width=%275%27 height=%2720%27/%3E%3C/g%3E%3C/svg%3E">
<style>
${fonts}${css}
</style>
</head>
<body>
<div id="root"></div>
<script>
${js}
</script>
</body>
</html>
`;

const out = path.join(here, "index.html");
fs.writeFileSync(out, html);
console.log("wrote index.html  %.1f KB", Buffer.byteLength(html) / 1024);
