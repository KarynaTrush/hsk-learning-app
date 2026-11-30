import { readFileSync } from "node:fs";

const css = readFileSync("src/styles/theme.css", "utf8");

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) return {};
  const end = css.indexOf("}", start);
  const tokens = {};
  for (const match of css.slice(start, end).matchAll(/--([a-z-]+):\s*([^;]+);/g)) tokens[match[1]] = match[2].trim();
  return tokens;
}

function parse(color) {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) return { r: parseInt(hex[1].slice(0, 2), 16), g: parseInt(hex[1].slice(2, 4), 16), b: parseInt(hex[1].slice(4), 16), a: 1 };
  const rgba = color.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const [r, g, b, a = 1] = rgba[1].split(",").map((v) => Number(v.trim()));
    return { r, g, b, a };
  }
  return null;
}

function over(top, bottom) {
  return { r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 };
}

function luminance({ r, g, b }) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(foreground, background) {
  const a = luminance(over(foreground, background));
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const PAIRS = [
  ["foreground", "background", 4.5],
  ["foreground", "card", 4.5],
  ["foreground", "secondary", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "card", 4.5],
  ["muted-foreground", "secondary", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary-text", "background", 4.5],
  ["primary-text", "card", 4.5],
  ["primary-text", "secondary", 4.5],
  ["accent-text", "background", 4.5],
  ["accent-text", "card", 4.5],
  ["accent-text", "secondary", 4.5],
];

const themes = { светлая: { ...block(":root") }, тёмная: { ...block(".dark") } };
themes["тёмная"] = { ...themes["светлая"], ...themes["тёмная"] };

let failures = 0;
for (const [name, tokens] of Object.entries(themes)) {
  console.log(`\nТема: ${name}`);
  for (const [fg, bg, min] of PAIRS) {
    const f = parse(tokens[fg] || "");
    const b = parse(tokens[bg] || "");
    if (!f || !b) continue;
    const value = ratio(f, over(b, { r: 255, g: 255, b: 255, a: 1 }));
    const ok = value >= min;
    if (!ok) failures += 1;
    console.log(`  ${ok ? "OK    " : "НИЗКО "} ${fg} на ${bg}: ${value.toFixed(2)} (нужно ${min})`);
  }
}

if (failures) {
  console.log(`\nПар с низким контрастом: ${failures}`);
  process.exitCode = 1;
} else {
  console.log("\nВсе пары проходят WCAG AA");
}