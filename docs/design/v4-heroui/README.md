# Design v4 · HeroUI (final)

Live canvas: https://claude.ai/artifact/TnSX6fy7BKgMcR8Uew1ufM (page "v4 · HeroUI").
These `.dc.html` files are exports of the canvas: HTML with inline styles and a small logic class
per screen. Use them as the visual reference, not as code to ship. Build with real HeroUI v3
components (React, Tailwind v4) and override the theme as below.

## Tokens
- Font: Inter, `font-variant-numeric: tabular-nums` for all numbers. JetBrains Mono only for code.
- Neutrals (zinc): text #18181B · secondary #3F3F46 · muted #71717A · faint #A1A1AA ·
  border #E4E4E7 · page #F4F4F5 · subtle #FAFAFA · cards #FFFFFF.
- Accent cobalt #2D5BFF (tint #EAF0FF): insight, data, links, charts. Set HeroUI `--accent` to it.
- Amber #F5A524 (tint #FFF4DC, text #9A5B00 / #5A3C00): money and credits only.
- Rose #E5484D (tint #FDECEC, text #B4232B): problems and struggles only.
- Green #12B76A / text #067647 (tint #ECFDF3): success, verified.
- Primary buttons are dark (#18181B), not accent.
- Cards: radius 16–18px, no border, shadow `0 0 0 1px rgba(24,24,27,.05), 0 2px 12px rgba(24,24,27,.06)`.
- Pills and tabs: radius 999px; inputs and small buttons 10–12px.

## Layout
- Founder: white app shell with left sidebar (240px) on a #F4F4F5 page, 12px gutter.
- Tester: top bar with pill nav and amber balance chip; content max-width 1240px; phone version
  (HTHome) for small screens. Every screen must work from 360px wide.
