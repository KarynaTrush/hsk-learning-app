import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set(["theme.css"]);
const changed = [];

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

function fixCss(text) {
  return text.replace(/(?<![\w-])(color:\s*)var\(--(primary|accent)\)/g, "$1var(--$2-text)");
}

function fixJsx(text) {
  return text.replace(/(?<![\w-])color:\s*[^,}\n]+/g, (match) => match.replace(/var\(--(primary|accent)\)/g, "var(--$1-text)"));
}

for (const path of walk("src")) {
  const name = path.split("/").pop();
  if (SKIP.has(name)) continue;
  let fix = null;
  if (path.endsWith(".css")) fix = fixCss;
  else if (path.endsWith(".jsx")) fix = fixJsx;
  if (!fix) continue;
  const before = readFileSync(path, "utf8");
  const after = fix(before);
  if (after !== before) {
    writeFileSync(path, after);
    changed.push(path);
  }
}

console.log(changed.length ? `Обновлено файлов: ${changed.length}\n${changed.join("\n")}` : "Менять нечего: все цвета текста уже на новых токенах");