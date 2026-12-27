# Mobile-First Fold Optimization, Tactile Shelves & Reading Ergonomics

Polished desktop layouts frequently collapse into slow, awkward tall stacks on mobile (`360x800` / `375x667`). Use these tested structural patterns to give mobile first-class craft without duplicating business logic or state.

---

## 1. Custom Above-the-Fold Mobile Hero (Single Canvas, Zero Duplication)

**Anti-Pattern:** Rendering two `<HeroCanvas />` components (one `lg:hidden` mobile copy, one `hidden lg:block` desktop copy). Hidden CSS canvases still allocate memory, hook listeners, and confuse ResizeObservers (`0x0` rect).

**The Solution — CSS Grid Row Placement (`lg:grid-cols-12` + `lg:row-span-2`):**
Keep one ordered JSX tree (`1. Headline/Thesis`, `2. Interactive Canvas`, `3. Primary CTAs + Quick Links`) and place Cells 1 & 3 into Desktop Left Column (`lg:col-span-7 lg:col-start-1`) while Cell 2 spans both desktop rows on the right (`lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2`):
- **Mobile (`< 1024px`) Flow:** Headline (`~74px`) → concise thesis + copper left-border availability strip (`~84px`) → inline compact dot-matrix canvas (`min-h-[154px]`) → side-by-side `grid-cols-2` primary CTAs (`Explore Work` + `View Resume`, `min-h-[44px]`) + single-line social/journal quick links. Fits comfortably inside **`~560px`** total vertical height so the signature interactive visual and CTAs sit cleanly above the fold on both **`360x800`** and **`375x667`**.
- **Desktop (`1024px+`) Flow:** Renders identically to a classic asymmetric `7 / 5` split with left copy stack + actions aligned beside the right hero canvas.

---

## 2. Mobile Publication Shelves & Accessible Modals/Spreads

1. **Snap-Scrolling Horizontal Mobile Shelf (`< lg`) vs Desktop Grid (`lg+`):**
   - On mobile, avoid 5 stacked tall cover cards pushing page length endlessly. Use `flex overflow-x-auto snap-x snap-mandatory gap-4` showing ~78–82% width per volume so the next book cover visibly peeks at the right edge.
   - Track active slide index dynamically from true element midpoints (`offsetLeft + offsetWidth / 2` closest to `scrollLeft + clientWidth / 2`) paired with crisp prev/next `40px+` icon buttons and dot indicators.
2. **One-Handed Reader Transition & Focus Restoration:**
   - Save scroll position (`savedScrollYRef.current = window.scrollY`) and `#publication-<slug>` hash (`window.history.pushState`) when opening a cover.
   - Support `Escape` to close cleanly, `ArrowLeft`/`ArrowRight` (and deliberate horizontal swipe `|dx| >= 48 && |dx| > |dy| * 1.35`) to turn pages.
   - On close, replace hash cleanly (`history.replaceState`), restore `scrollY` immediately (`behavior: "instant"`), and return keyboard focus to the triggering cover (`btn?.focus({ preventScroll: true })`).

---

## 3. Navigation, Scroll Reset & Next.js SPA Hygiene

### Fixing Deep-Page Footer Links Opening Scrolled Down
In Next.js App Router (especially v16 with global `scroll-behavior: smooth`), navigating from the bottom of a long home page (`/`) to a shorter secondary page (`/contact`, `/blog`) inside sticky navbars can retain non-zero scroll offset:
1. Add `data-scroll-behavior="smooth"` cleanly onto `<html ...>` in RootLayout.
2. Mount a tiny `RouteScrollReset` component tracking `usePathname()` and `popstate`: whenever `pathname` changes without a `#hash` and not triggered by browser Back/Forward `popstate`, call `window.scrollTo({ top: 0, left: 0, behavior: "instant" })` (plus a single `requestAnimationFrame` safety check). Hash anchors (`/#engineering`) and browser Back restoration remain untouched.

### Minimal Top-Morph Navbar
- Start taller (`h-16`) at top of page, compact smoothly on scroll (`h-13` + subtle `backdrop-blur-md` + `shadow-paper`) with a `1.5px` copper scroll progress rule along its bottom edge.
- Show dynamic quiet section breadcrumb beside the site wordmark via `IntersectionObserver` (`rootMargin: "-30% 0px -60% 0px"`) animated smoothly (`AnimatePresence` subtle `4px` y-glide).
- On mobile, open a clean bordered slide-down sheet (`max-h-[calc(100vh-4rem)]`, trapped `Tab` focus loop, `Escape` returns focus to toggle trigger, every link `min-h-[44px]`).

---

## 4. Long-Form Reading & Honest Interactive Micro-Controls

- **Reading Width & ToC:** Keep article prose strictly constrained (`max-w-[740px]`) paired with a sticky right ToC rail at `xl+` (`IntersectionObserver` highlight) and a collapsible `<details>` ToC above content on smaller screens.
- **Zero-Overflow Code & Tables:** Always wrap `<pre>` blocks and data `<table>` elements in `overflow-x-auto max-w-full`. Never let a single wide SQL/TypeScript line or URL expand document `scrollWidth` past `360px` on mobile.
- **Honest Clipboard States (Never Lie):**
  Only display `"Copied"` + confirmation pulse if `await navigator.clipboard.writeText(...)` resolves. If `navigator.clipboard` is unavailable or rejects (headless/restricted permissions), explicitly show `"Copy blocked"` (`aria-live="polite"`) so users are never misled.
- **Touch Tap & Hover Rules:** Enforce `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent` across buttons/links so taps register cleanly with zero 300ms iOS/Android double-tap delay.
