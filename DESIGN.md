# EntryGo Design System (`DESIGN.md`)

**Tagline:** Fast, secure QR entry for every event.  
**Single Source of Truth:** `assets/css/tokens.css`

## Tokens
- **Primary**: `#4F46E5` (hover `#4338CA`)
- **Semantic**: Success `#10B981`, Warning `#F59E0B`, Danger `#EF4444`
- **Tiers**: Standard `#64748B`, VIP `#D97706`, Backstage `#7C3AED`
- **Themes**: Light (`#F8FAFC` / `#FFFFFF`) and Dark (`#0B101B` / `#111827`), defaulting to `prefers-color-scheme`.
- **Typography**: `Manrope` (headings), `Inter` (UI + `tabular-nums`), `JetBrains Mono` (codes/tokens).
- **Spacing**: `4, 8, 12, 16, 24, 32, 48, 64, 96px`.
- **Radii**: `8, 12, 16, 24px`.
- **Elevation**: 3 soft shadows max (`--eg-shadow-1`, `--eg-shadow-2`, `--eg-shadow-3`), zero `!important`, zero neon glow.

## Shared Components
- `assets/js/components/header.js` — 64px sticky header with Lucide-style 1.75 stroke SVG icons and theme toggle.
- `assets/js/components/footer.js` — 4-column footer with `entrygo@shahdhairyah.in` support button and operational status.
