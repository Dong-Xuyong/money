# dong-ui

Canonical shared design system for Dong's Hub and GitHub Pages apps.

## Files

- `theme.css` — Warm-cream light (`#f6f4ef` / `#ffffff`) and obsidian dark (`#141414` / `#1f1f1f`) tokens, glass/card utilities, and Hub-only theme toggle styles
- `theme.js` — Reads and applies `localStorage` key `dong-ui-theme` with `prefers-color-scheme` fallback, `<meta name="theme-color">` sync, and cross-tab `storage` sync. Never auto-injects a toggle button; the light/dark switch lives only in the Hub.

## Drop-in

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Encode+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="dong-ui/theme.css" />
<link rel="stylesheet" href="styles.css" />
<script src="dong-ui/theme.js"></script>
```

The theme toggle belongs only in the Hub. Money omits the toggle and automatically inherits the Hub's saved light/dark theme via `dong-ui/theme.js`.

Optional early script in `<head>` (before CSS paint) is already handled by `theme.js` applying on load; put the script in `<head>` without `defer` if FOUC is noticeable.

## API

```js
DongUI.initTheme({ toggleEl });
DongUI.setTheme("light" | "dark" | "system");
DongUI.toggleTheme();
DongUI.getTheme(); // "light" | "dark"
```

Canonical source: `Second Brain/shared/dong-ui/`. Each public app vendors a copy under `dong-ui/`.
