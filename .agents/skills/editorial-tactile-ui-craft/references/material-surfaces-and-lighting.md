# Material Surfaces, Color Discipline & Directional Lighting

This reference encodes the exact visual system used to replace flat digital `#FFFFFF` / `#000000` backgrounds with tactile physical surfaces while keeping WCAG contrast and sub-millisecond paint times.

---

## 1. Three-Color Publication Identity + Reserved Technical Channel

Instead of spreading saturated rainbow gradients across UI chrome, anchor the entire palette to three matte physical foundations plus one high-separation accent reserved strictly for technical diagrams, benchmarks, and metadata badges:

| Token | Light Mode (Archival Paper) | Dark Mode (Matte Graphite) | Purpose & Contrast Rule |
|---|---|---|---|
| `--bg` | `#F3F1EB` | `#202326` | Never pure `#FFFFFF` or `#000000`. Matches uncoated cream stock & deep charcoal graphite. |
| `--surface` | `#F8F6F1` | `#272B2F` | Elevated plates, book spreads, code cards. |
| `--surface-muted` | `#EAE7DF` | `#2F3439` | Recessed controls, secondary pills, header strips. |
| `--text-primary` | `#202326` | `#ECEAE2` | Primary headings & high-contrast ink. |
| `--text-secondary` | `#53585E` | `#AFB4BC` | Body copy & muted descriptions. |
| `--text-tertiary` | `#757B82` | `#848B94` | Monospace timestamps, labels, captions. |
| `--border` | `#D8D4CA` | `#363B41` | Editorial hairlines & structural rules. |
| `--border-strong` | `#BAB5AA` | `#4A5159` | Interactive button outlines, plate frames. |
| `--primary` | `#A84E24` | `#DE8A5E` | Matte copper CTA & active indicator (~4.95:1+ AA contrast on paper/graphite). |
| `--accent` | `#1E4E79` | `#78A8D8` | ~170° wheel separation slate-blue reserved for SVGs, architecture links, measurements. |

---

## 2. Why Real Physical Textures Need Raking Light & Shadows

A common mistake in Light Mode is adding faint grayscale noise at 2–3% opacity — it looks imperceptible on modern displays or dirty like JPEG artifacts. Make physical textures **actually read cleanly** in both Light and Dark themes:

1. **Pre-rendered Seamless Heightfield WebPs (260px–320px):**
   - Store crisp, small, repeatable `.webp` heightfields in `public/textures/` (`paper-archival.webp`, `paper-ledger.webp`, `editorial-twill.webp`, `linen-shelf.webp`, `graphite-mineral.webp`, `graphite-cloth.webp`).
   - Avoid browser `<svg><filter><feTurbulence>` noise overlays across full-screen fixed containers; baked WebPs scroll at 60fps on mobile GPUs without raster invalidation.
2. **Directional Overhead Raking Light + Perimeter Shadow:**
   Combine three layers in `background-image` (top to bottom):
   - **Warm key-light pool** at upper-left (`radial-gradient(ellipse 68% 70% at 24% 24%, rgba(255, 254, 250, 0.12), transparent 62%)`).
   - **Opposite corner vignette** (`radial-gradient(ellipse 92% 88% at 90% 94%, rgba(28, 30, 34, 0.12), transparent 66%)`).
   - **Repeating material tile** (`url("/textures/paper-archival.webp")`, `background-repeat: no-repeat, no-repeat, repeat`).
3. **Top-Left Highlight Bevel + Multi-Layer Shadow Stack:**
   Physical objects catch light on their upper-left bevel and cast both a tight contact shadow and a softer directional shadow:
   ```css
   --shadow-paper:
     inset 1px 1px 0 0 rgba(255, 254, 250, 0.65),
     0 2px 5px rgba(28, 30, 34, 0.12),
     5px 14px 30px -10px rgba(28, 30, 34, 0.22),
     0 0 0 1px rgba(28, 30, 34, 0.08);
   ```

---

## 3. Section-by-Section Material Alternation

Never paint an entire long page with one flat background or alternating gray boxes. Assign each major band a distinct paper stock or cloth surface so scrolling feels like turning physical leaves:

- **Hero Canvas:** Warm laid archival stock with gentle top-highlight lip (`inset 0 1px 0`) and soft bottom seam shadow (`inset 0 -22px 40px -18px rgba(28,30,34,0.15)`).
- **Recessed Archive / Shelf Cavity:** Slightly deeper buckram linen stock with pronounced inner occlusion shadows along all 4 inner edges (`inset 0 28px 46px -14px rgba(28,30,34,0.26)`) + a physical `.shelf-ledge::after` cast shadow rule directly under volumes.
- **Interactive Directory / Engineering Index:** Diagonal cotton twill stock (`linear-gradient(135deg, ...)` subtle dark corner wash + woven pattern).
- **Financial / Accounting / Tabular Case Study:** Ruled ledger paper (`paper-ledger.webp`) with subtle horizontal rule lines (`32px` cadence in dark mode).
- **Systems / Hardware / Terminal Case Study:** Dedicated charcoal mineral surface (`.material-graphite-mineral`) with a faint overhead lamp glow and slate-blue crosshairs, maintaining intentional atmospheric shift mid-page.
- **Closing Contact Colophon:** Deep hardbound buckram back cover with a slow breathing copper rim glow (`ambientRimBreath` — opacity-only GPU animation).

---

## 4. Physical Book Binding, Gutter & Fore-Edge Details

To give cards or publication tiles physical weight without heavy chrome:
- **Cloth Spine:** Narrow left edge band with diagonal repeating weaves + subtle inner seam shadow (`inset -2px 0 5px rgba(0,0,0,0.16)`).
- **Multi-Page Fore-Edge:** `repeating-linear-gradient(to right, rgba(32,35,38,0.09) 0 1px, rgba(255,255,255,0.42) 1px 2px)` along right edge showing stacked paper thickness.
- **Two-Page Open Spread Curved Page Lighting:** Left spread page darkens subtly toward the center binding (`inset -28px 0 38px -16px rgba(28,30,34,0.3)`), while right spread page catches a paper crest highlight ~16% from the spine before tapering off.

---

## 5. Dark Mode Color Harmony Fixes

### Contribution Heatmaps & Density Charts
GitHub-default greens or uncalibrated neon blues clash harshly against warm matte graphite (`#202326`) and copper (`#DE8A5E`). Replace with an explicit lightness-stepped warm copper ramp matching the primary brand accent:
- Level 0 (empty): `bg-[#E6E2D7] border-[#D4CFC3]` (Light) / `dark:bg-[#2F343A] dark:border-[#424850]` (Dark)
- Level 1 → 4 Light: `#E8C5B2` → `#D59371` → `#BE683F` → `#A84E24`
- Level 1 → 4 Dark: `#5E3624` → `#8E4C2F` → `#BC663E` → `#DE8A5E`

### Dual-Theme Syntax Highlighting (Zero Flash / Zero Client JS)
Configure Shiki on the server with `defaultColor: false` and `themes: { light: "github-light", dark: "github-dark-dimmed" }`, then map CSS variables in `globals.css`:
```css
.shiki-wrap .shiki,
.shiki-wrap .shiki span {
  color: var(--shiki-light) !important;
  background-color: transparent !important;
}
html.dark .shiki-wrap .shiki,
html.dark .shiki-wrap .shiki span {
  color: var(--shiki-dark) !important;
  background-color: transparent !important;
}
```
This guarantees instant theme switches with zero hydration mismatch and zero client highlighter bundle.
