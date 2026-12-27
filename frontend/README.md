# Bharat Enterprise — Frontend Application

Cloud ERP & GST Billing Single-Page Application built with **React 19**, **Vite**, **Tailwind CSS**, **TanStack React Query**, **TanStack Virtual**, **SWR**, and **GSAP / Framer Motion**.

## Key Capabilities

- **Editorial Marketing & Auth Pages (`v2.12.0`)**: Tactile archival stationery design system (`src/pages/Landing/` & `src/pages/Auth/`) paired with live interactive Format-Aware Print, Batch FEFO, Khata Spread, and GST/Analytics demos.
- **Format-Aware Document Printing**: Modular print engine (`src/features/documentPrinting/`) supporting **A4 1x Full Page**, **A4 2x Half Sheet**, **A4 1x Half Sheet**, **Thermal 80mm POS**, and **Thermal 58mm POS** with 12 customizable invoice columns (`Qty` → `Amount`).
- **Inter-State IGST & Public Share Viewer (`v2.13.0`)**: Interactive **"Out-of-State Bill (IGST)"** controls across Invoice Create, Edit, and View, exact slab-wise GST reporting (`GstReportPage`), Credit Note inheritance UI, and sanitized customer view (`PublicInvoicePage`).
- **Cookie-Only Client Auth & Caching**: `withCredentials: true` Axios transport (zero `localStorage` tokens), `useSWR` Frame-0 pre-seeding, cross-tab `BroadcastChannel` sync, and hardware-adaptive performance scaling (`usePerformanceMode`).
- **Build-Time SEO & AI Crawler Docs**: `vite.config.js` (`dynamicSeoPlugin`) injects canonical domain links across `llms.txt`, `llms-full.txt`, `landing.md`, `/docs/*.md`, `sitemap.xml`, and `robots.txt`; `scripts/prerender.mjs` snapshots `/landing`, `/privacy-policy`, and `/terms`.

## Development & Build Commands

```bash
npm install
npm run dev       # Starts Vite dev server on http://localhost:3000 with /api proxy & live /llms.txt middleware
npm run build     # Builds production dist/ bundle, resolves %DOMAIN% in AI Markdown files, and prerenders public routes
npm run lint      # Runs ESLint across frontend source files
```

See [PRINT-POSITIONING-GUIDE.md](PRINT-POSITIONING-GUIDE.md) and [SECURITY.md](SECURITY.md) for frontend engineering details.
