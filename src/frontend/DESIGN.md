# DESIGN.md — Primark Watch.it Frontend Design System

Material Design 3 (`m3.material.io/develop`) token architecture calibrated to Primark's official brand palette (`colors.constant.ts`).

## 1. Official Primark Color Tokens (`src/styles/_m3-tokens.scss`)

### Brand & Surfaces (Light Mode)
| Token | Hex | Primark Constant | Usage |
| :--- | :--- | :--- | :--- |
| `--md-sys-color-brand` | `#00AFDB` | `COLOR_PRIMARY` | Primark wordmark, primary brand accents |
| `--md-sys-color-brand-soft` | `#7FD6EC` | `COLOR_BLUE_BRAND_50` | Dark mode primary & highlights |
| `--md-sys-color-primary-container` | `#DDF0F3` | `COLOR_PASTEL_OYSTER_BAY` | Tonal Hero card, active chips, FAB |
| `--md-sys-color-background` | `#F5F3F2` | `COLOR_ADDITIONAL_WARM_GRAY_3U` | Page canvas |
| `--md-sys-color-surface-container` | `#F4F1E6` | `COLOR_ADDITIONAL_ALABASTER` | Editorial evidence cards & tonal containers |
| `--md-sys-color-surface-container-lowest` | `#FFFFFF` | `COLOR_PRIMARY_WHITE` | Elevated trend cards & dialogs |

### Semantic Signal Roles
| Signal | Trajectory Stage | Foreground | Tonal Container | Primark Constant |
| :--- | :--- | :--- | :--- | :--- |
| **BUY** | Accelerating | `#2C7D3D` | `#E4EFD3` | `COLOR_SUCCESS` / `COLOR_PASTEL_WILLOW_BROOK` |
| **WATCH** | Emerging / Peaking | `#E56800` | `#F6ECDD` | `COLOR_WARNING` / `COLOR_PASTEL_ISLAND_SPICE` |
| **REMOVE** | Fading | `#D0050C` | `#FCEBEC` | `COLOR_ERROR` / `COLOR_PASTEL_AMOUR` |

## 2. De-Boxified M3 Layout Principles
1. **Tonal Separation Over Borders:** Separate cards and sections with surface tone (`#F5F3F2` canvas → `#FFFFFF` elevated cards → `#F4F1E6` evidence containers) and soft M3 elevation (`--md-sys-elevation-1`) rather than harsh 1px borders or colored top bars.
2. **Typography:** `Nunito` for display headings, `Plus Jakarta Sans` for dense buyer UI copy, `JetBrains Mono` for scores/momentum/SKUs, and `Material Symbols Rounded` for icons.
3. **Shape Scale:** `8px` badges/chips, `12px` inputs, `20px` cards, `28px` Hero & Dialogs, `9999px` pill buttons & segmented controls.
4. **Evidence Clarity (< 3 Clicks):** Every dashboard card opens directly into the Trend Detail page with grounded source citations and 13-week trajectory curves in 1 click.
