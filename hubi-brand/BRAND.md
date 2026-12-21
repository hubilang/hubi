# Hubi logo: 01 Tick tittle

*Chosen 21 December 2026.*

A custom monoline "hubi" wordmark where the dot on the i is a check. Hubi is Somali for "make sure", and the check stands for what the compiler does: it proves the rules hold. The symbol is the h with its check, so it still reads as Hubi at 16 px.

One mark covers both the **Hubi language** and the **hubilang GitHub org**.

## Colours

| Name | Hex | Use |
|---|---|---|
| Ink | `#0F1419` | Letters on light backgrounds, icon tile |
| Paper | `#F7F7F4` | Letters on dark backgrounds |
| Pass | `#19A35A` | The check, always |
| Sky (alternative accent) | `#4189DD` | Optional; the Somali flag blue |

## Files

Suggested place in the repo: `assets/brand/`.

| File | Use it for |
|---|---|
| `svg/hubi-wordmark.svg` | README header, docs, site on light backgrounds |
| `svg/hubi-wordmark-white.svg` | Same, on dark backgrounds |
| `svg/hubi-symbol.svg` | The h + check alone, on light backgrounds |
| `svg/hubi-symbol-white.svg` | The h + check alone, on dark backgrounds |
| `svg/hubi-icon.svg` | App or extension icon (rounded tile) |
| `svg/hubi-avatar.svg`, `png/hubi-avatar-500.png` | GitHub org avatar for hubilang. Upload the 500 px PNG; GitHub rounds the corners itself |
| `svg/hubi-file-icon.svg`, `png/hubi-file-icon-192.png` | `.hubi` file icon (VS Code extension, GitHub Linguist later) |
| `svg/favicon.svg`, `png/favicon-16.png`, `png/favicon-32.png`, `png/favicon.ico` | Website favicon |
| `png/apple-touch-icon.png` | 180 px icon for phones |
| `png/hubi-icon-512.png`, `png/hubi-symbol-512.png`, `png/hubi-symbol-white-512.png` | Social cards, npm, anywhere that needs a PNG |
| `png/hubi-wordmark-1200.png`, `png/hubi-wordmark-white-1200.png` | Places that don't accept SVG |

## README header

Switches between the dark and light wordmark to match GitHub's theme:

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/hubi-wordmark-white.svg">
    <img src="assets/brand/svg/hubi-wordmark.svg" alt="Hubi" width="220">
  </picture>
</p>
```

## Website favicon (hubi-lang.org)

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

## Rules

- Smallest size: 16 px for the symbol, 72 px wide for the wordmark.
- Clear space: one check width on every side.
- The check is always the Pass green (or Sky, if you switch accents everywhere). The letters stay Ink or Paper.
- Don't retype the wordmark in a font; always use the SVG. It's drawn by hand on a grid, not set in a typeface.
- Don't stretch, rotate, outline or add shadows.

## Construction

Monoline, 14-unit stroke, round caps and joins. Ascender at y=10, x-height at y=40, baseline at y=100, curve radius 24. Letters sit 30 units apart, centre line to centre line.

## SVG source

Small enough to copy straight into files if the downloaded set isn't handy.

**hubi-wordmark.svg** (for the white version, change `#0F1419` to `#F7F7F4`)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -12 274 120" width="274" height="120" role="img" aria-label="hubi">
  <title>hubi</title>
  <g fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#0F1419" d="M10 10V100M10 64A24 24 0 0 1 58 64V100M88 40V76A24 24 0 0 0 136 76M136 40V100M166 10V100M166 64A24 24 0 0 1 214 64V76A24 24 0 0 1 166 76M244 40V100"/>
    <path stroke="#19A35A" d="M233 6L244 17L263 -4"/>
  </g>
</svg>
```

**hubi-symbol.svg** (for the white version, change `#0F1419` to `#F7F7F4`)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 110" width="104" height="110" role="img" aria-label="Hubi">
  <title>Hubi</title>
  <g fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#0F1419" d="M10 10V100M10 64A24 24 0 0 1 58 64V100"/>
    <path stroke="#19A35A" d="M64 24L75 35L94 14"/>
  </g>
</svg>
```

**hubi-icon.svg** (rounded tile)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Hubi">
  <title>Hubi</title>
  <rect width="120" height="120" rx="26" fill="#0F1419"/>
  <g transform="translate(60 60) scale(0.7) translate(-52 -55)" fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#F7F7F4" d="M10 10V100M10 64A24 24 0 0 1 58 64V100"/>
    <path stroke="#19A35A" d="M64 24L75 35L94 14"/>
  </g>
</svg>
```

**hubi-avatar.svg** (full-bleed square for GitHub)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="500" height="500" role="img" aria-label="hubilang">
  <title>hubilang</title>
  <rect width="120" height="120" fill="#0F1419"/>
  <g transform="translate(60 60) scale(0.62) translate(-52 -55)" fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#F7F7F4" d="M10 10V100M10 64A24 24 0 0 1 58 64V100"/>
    <path stroke="#19A35A" d="M64 24L75 35L94 14"/>
  </g>
</svg>
```

**favicon.svg** (slightly heavier strokes so the check survives at 16 px)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="32" height="32">
  <rect width="120" height="120" rx="26" fill="#0F1419"/>
  <g transform="translate(60 60) scale(0.78) translate(-52 -55)" fill="none" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#F7F7F4" d="M10 10V100M10 64A24 24 0 0 1 58 64V100"/>
    <path stroke="#19A35A" d="M64 24L75 35L94 14"/>
  </g>
</svg>
```

**hubi-file-icon.svg** (`.hubi` files)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 120" width="96" height="120" role="img" aria-label=".hubi file">
  <title>.hubi file</title>
  <path d="M10 4H62L92 34V110A6 6 0 0 1 86 116H10A6 6 0 0 1 4 110V10A6 6 0 0 1 10 4Z" fill="#FFFFFF" stroke="#0F1419" stroke-width="4" stroke-linejoin="round"/>
  <path d="M62 4V28A6 6 0 0 0 68 34H92" fill="none" stroke="#0F1419" stroke-width="4" stroke-linejoin="round"/>
  <g transform="translate(46 76) scale(0.4) translate(-52 -55)" fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">
    <path stroke="#0F1419" d="M10 10V100M10 64A24 24 0 0 1 58 64V100"/>
    <path stroke="#19A35A" d="M64 24L75 35L94 14"/>
  </g>
</svg>
```
