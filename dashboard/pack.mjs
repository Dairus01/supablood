// Puts the dashboard files into src/dashboard_files.blood, so they are part of the program.
//   node dashboard/pack.mjs          writes the file
//   node dashboard/pack.mjs --check  fails when the file is out of date
import { readFileSync, writeFileSync } from "node:fs";

const here = (p) => new URL(p, import.meta.url);
const text = (p) => readFileSync(here(p), "utf8").replaceAll("\r\n", "\n");
const lit = (s) => JSON.stringify(s).replaceAll("$", "$$$$");
const out = `/// Made by dashboard/pack.mjs from the files in dashboard/. Change those, not this file.
namespace supablood

pub const DASHBOARD_HTML: str = ${lit(text("index.html"))}

pub const DASHBOARD_CSS: str = ${lit(text("style.css"))}

pub const DASHBOARD_JS: str = ${lit(text("app.js"))}
`;
const target = "../src/dashboard_files.blood";
if (process.argv.includes("--check")) {
  if (text(target) !== out) {
    console.error("src/dashboard_files.blood is out of date. Run: node dashboard/pack.mjs");
    process.exit(1);
  }
} else {
  writeFileSync(here(target), out);
}
