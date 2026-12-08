# EntryGo Horizon — UI/UX Audit

## Summary of Visual & Structural Upgrades
1. **Design Tokens & Theme Support**: Centralized all colors, spacing, radii, and typography in `assets/css/tokens.css` with Dark (`#0B101B`) and Light (`#F8FAFC`) theme support.
2. **Restrained Enterprise Surfaces**: Replaced heavy neon gradients and excessive glassmorphism with clean, bordered SaaS surfaces in `assets/css/horizon.css`.
3. **Typography & Tabular Metrics**: Applied `tabular-nums` to all KPI counters and `JetBrains Mono` to gate codes and identifiers.
4. **Accessibility**: Added standardized `:focus-visible` rings, `prefers-reduced-motion` support, and `overflow-x: hidden` to prevent horizontal scroll on mobile viewports.
