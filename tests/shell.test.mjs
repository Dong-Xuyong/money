import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const themeCss = fs.readFileSync(new URL("../dong-ui/theme.css", import.meta.url), "utf8");
const themeJs = fs.readFileSync(new URL("../dong-ui/theme.js", import.meta.url), "utf8");

test("Money title is the hub link and there is no separate Hub button", () => {
  assert.match(html, /<a class="topbar-title-link" href="https:\/\/dong-xuyong\.github\.io\/"/);
  assert.match(html, />Money<\/a>/);
  assert.equal(html.includes("← Hub"), false);
  assert.equal(html.includes("hub-link"), false);
  assert.equal(html.includes("Back to Hub"), false);
});

test("sub-app has zero theme toggle and still loads canonical dong-ui", () => {
  assert.equal(html.includes("data-dong-theme-toggle"), false);
  assert.equal(html.includes("dong-theme-toggle"), false);
  assert.equal(html.includes("Toggle color theme"), false);
  assert.equal(html.includes('data-icon="sun"'), false);
  assert.equal(html.includes('data-icon="moon"'), false);
  assert.match(html, /dong-ui\/theme\.css/);
  assert.match(html, /dong-ui\/theme\.js/);
  assert.match(html, /Encode\+Sans/);
  assert.match(themeCss, /--bg-hex: #f6f4ef/);
  assert.match(themeCss, /--bg-hex: #141414/);
  assert.match(themeJs, /dong-ui-theme/);
  assert.match(themeJs, /prefers-color-scheme:\s*dark/);
  assert.match(themeJs, /addEventListener\("storage"/);
  assert.match(themeJs, /never[\s\S]*auto-injects a toggle button/);
});

test("app source never mounts a theme toggle or sun/moon control", () => {
  const files = [
    "index.html",
    "app.js",
    "styles.css",
    "views/ui.js",
    "views/advice.js",
    "views/advisor-panel.js",
  ];
  for (const file of files) {
    const source = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
    assert.equal(source.includes("data-dong-theme-toggle"), false, file);
    assert.equal(source.includes("dong-theme-toggle"), false, file);
    assert.equal(source.includes("Toggle color theme"), false, file);
    assert.equal(source.includes("toggleTheme"), false, file);
  }
});

test("dong-ui layout tokens keep 16px cards, 999px chips, tabular numbers, and 44px taps", () => {
  assert.match(css, /--card-radius: 16px/);
  assert.match(css, /--pill-radius: 999px/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /\.topbar-title-link[\s\S]*min-height: 44px/);
  assert.match(css, /\.chip \{[\s\S]*min-height: 44px/);
  assert.match(css, /\.ui-btn \{[\s\S]*min-height: 44px/);
});
