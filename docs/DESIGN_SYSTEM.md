# EntryGo Horizon — Design System

## Color Tokens (`assets/css/tokens.css`)
- **Brand**: Primary `#6366F1`, Primary Hover `#4F46E5`, Accent `#818CF8`
- **Semantic**: Success `#10B981`, Warning `#F59E0B`, Error `#EF4444`, Info `#0EA5E9`
- **Dark Theme (Default)**: Background `#0B101B`, Surface `#111827`, Secondary `#161E2D`, Elevated `#1E293B`, Text `#F8FAFC`, Secondary Text `#94A3B8`, Border `#263244`
- **Light Theme (`[data-theme="light"]`)**: Background `#F8FAFC`, Surface `#FFFFFF`, Secondary `#F1F5F9`, Text `#0F172A`, Secondary Text `#475569`, Border `#E2E8F0`

## Typography & Spacing
- **Headings**: `Manrope`, tight tracking (`-0.02em`)
- **Interface & Metrics**: `Inter` with `font-variant-numeric: tabular-nums`
- **Identifiers**: `JetBrains Mono`
- **Spacing Scale**: `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96px`
- **Radii**: `6, 8, 12, 16, 24px`

## Accessibility & Motion
- WCAG 2.2 AA `:focus-visible` outlines (`2px solid #6366F1`, `2px` offset)
- `@media (prefers-reduced-motion: reduce)` disables decorative transitions/animations
- Restrained SaaS surfaces (`horizon.css`) eliminating excessive neon glow and backdrop blur
