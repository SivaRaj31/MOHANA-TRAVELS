// Build: patch the original page into src/template.html, bundle the cloud code, write public/.
//   node build.mjs            -> public/index.html + public/app.js
//   node build.mjs --test     -> same, but Firebase is replaced by a local stand-in (tests/fake) for browser tests
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const test = process.argv.includes("--test");
const out = test ? "tests/site" : "public";
execFileSync("python3", ["tools/make-template.py"], { stdio: "inherit" });
const alias = test ? {
  "firebase/app": "./tests/fake/app.js", "firebase/firestore": "./tests/fake/firestore.js",
  "firebase/auth": "./tests/fake/auth.js", "firebase/storage": "./tests/fake/storage.js"
} : {};
await build({ entryPoints: ["src/main.js"], bundle: true, minify: !test, format: "esm", target: "es2020", outfile: out + "/app.js", alias, logLevel: "info" });
const id = Date.now().toString(36);
if (test) {
  const fs = await import("node:fs");
  fs.mkdirSync(out + "/icons", { recursive: true });
  for (const f of ["mohana-logo.png", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"]) fs.copyFileSync("public/" + f, out + "/" + f);
  writeFileSync(out + "/sw.js", "/* tests: no service worker */");
  writeFileSync(out + "/firebase-config.js", 'window.FIREBASE_CONFIG={apiKey:"test-key",projectId:"test",authDomain:"x",storageBucket:"x",appId:"x"};');
} else {
  writeFileSync("public/sw.js", readFileSync("public/sw.js", "utf8").replace(/mohana-shell-[^"]*/, "mohana-shell-" + id));
}
writeFileSync(out + "/index.html", readFileSync("src/template.html", "utf8"));
console.log("built", out);
