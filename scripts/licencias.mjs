// Genera THIRD-PARTY-LICENSES.txt con los avisos de las librerías que se
// distribuyen dentro de Mareola. Se ejecuta con `npm run licenses` cada vez
// que cambian las dependencias.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const NOTICE_FILE = /^(licen[sc]e|copying|copyright|notice|unlicense)/i;
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n").trim();
const noticesIn = (dir) =>
  readdirSync(dir)
    .filter((name) => NOTICE_FILE.test(name) && statSync(join(dir, name)).isFile())
    .sort()
    .map((name) => read(join(dir, name)));

// npm: solo lo que acaba en el programa (no las herramientas de desarrollo).
const lock = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;
const npm = Object.entries(lock)
  .filter(([path, info]) => path && !info.dev && existsSync(path))
  .map(([path]) => {
    const pkg = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
    const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    return {
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      authors: pkg.author?.name ?? pkg.author ?? "autores del proyecto",
      url: repo ?? `https://www.npmjs.com/package/${pkg.name}`,
      notices: noticesIn(path),
    };
  });

// Rust: las dependencias normales de la compilación para Windows.
const cargo = (...args) =>
  execFileSync("cargo", [...args, "--manifest-path", "src-tauri/Cargo.toml", "--locked"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
const target = "x86_64-pc-windows-msvc";
const used = new Set(
  cargo("tree", "--target", target, "-e", "normal", "--prefix", "none", "--format", "{p}")
    .split("\n")
    .map((line) => line.split(" ").slice(0, 2).join(" ").trim()),
);
const crates = JSON.parse(cargo("metadata", "--format-version", "1", "--filter-platform", target))
  .packages.filter((p) => p.name !== "mareola" && used.has(`${p.name} v${p.version}`))
  .map((p) => ({
    name: p.name,
    version: p.version,
    license: p.license ?? "ver texto",
    authors: p.authors.join(", ") || "autores del proyecto",
    url: p.repository ?? `https://crates.io/crates/${p.name}`,
    notices: noticesIn(dirname(p.manifest_path)),
  }));

const packages = [...npm, ...crates].sort((a, b) => a.name.localeCompare(b.name));

// Los textos idénticos se escriben una sola vez, con la lista de quién los usa.
const texts = new Map();
for (const p of packages) {
  for (const text of p.notices) {
    const key = text.replace(/\s+/g, " ");
    if (!texts.has(key)) texts.set(key, { text, users: [] });
    texts.get(key).users.push(`${p.name} ${p.version}`);
  }
}

// Algunos paquetes no incluyen el texto: se añade el estándar de cada licencia.
const missing = packages.filter((p) => p.notices.length === 0);
const standard = [
  ["MIT", /Permission is hereby granted, free of charge/],
  ["Apache-2.0", /Apache License\s+Version 2\.0, January 2004[\s\S]*END OF TERMS AND CONDITIONS/],
  ["MPL-2.0", /Mozilla Public License,? [Vv]ersion 2\.0[\s\S]*Exhibit B/],
];
const fallbacks = standard
  .filter(([id]) => missing.some((p) => p.license.includes(id)))
  .map(([id, pattern]) => {
    const found = [...texts.values()].find((t) => pattern.test(t.text));
    if (!found) throw new Error(`No hay un texto de ${id} para los paquetes que no lo incluyen`);
    // El texto MIT empieza en el permiso: los derechos de autor son de otro paquete.
    const text = id === "MIT" ? found.text.slice(found.text.search(pattern)) : found.text;
    return `${id}\n\n${text}`;
  });

const rule = "=".repeat(78);
const out = [
  "AVISOS DE LICENCIAS DE TERCEROS",
  "",
  "Mareola incluye las librerías de código abierto que se listan abajo. Cada una",
  "conserva su licencia y sus derechos de autor. Se usan sin modificar; el código",
  "fuente de cada una (también el de las licencias MPL-2.0) está en la dirección",
  "indicada. Este archivo se genera con `npm run licenses`.",
  "",
  rule,
  "PAQUETES",
  rule,
  ...packages.map((p) => `${p.name} ${p.version} — ${p.license}\n  ${p.url}`),
  "",
  rule,
  "TEXTOS DE LAS LICENCIAS",
  rule,
  ...[...texts.values()].map((t) => `\n${rule}\nUsado por: ${t.users.join(", ")}\n${rule}\n\n${t.text}`),
  "",
  rule,
  "Paquetes que no incluyen su propio texto (derechos de sus respectivos autores):",
  ...missing.map((p) => `- ${p.name} ${p.version} (${p.license}): ${p.authors}`),
  "Se les aplica el texto estándar de su licencia:",
  rule,
  ...fallbacks.map((text) => `\n${text}\n\n${rule}`),
  "",
].join("\n");

writeFileSync("THIRD-PARTY-LICENSES.txt", out);
console.log(`${packages.length} paquetes (${npm.length} npm, ${crates.length} Rust), ${missing.length} sin texto propio`);
