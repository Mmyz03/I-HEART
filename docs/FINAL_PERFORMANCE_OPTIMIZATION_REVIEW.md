# I-HEART — Final Performance Optimization & Polish Review

**Date:** 2026-12-07  
**Target Environment:** `http://127.0.0.1:8002` (FastAPI Unified Host, Light Mode Only)

---

## 1. Identified Causes of Lag

Chrome DevTools Protocol (`Performance.getMetrics`, `PerformanceObserver` for LCP/CLS, and stepped `requestAnimationFrame` scroll profiling) and source inspection identified five concrete causes of sluggishness:

1. **Continuous Infinite Decorative `@keyframes` Loops (`frontend/css/style.css`):** Four infinite animations (`pulsePip`, `liveBadgePulse`, `heartPulse`, `scanlineSweep`) ran continuously on `index.html`, with `liveBadgePulse` animating `box-shadow` and forcing **46 style recalculations (`15.09 ms`)** across a 45-step scroll sweep.
2. **GPU-Intensive Blur & Permanent `will-change` Layers (`frontend/css/style.css`):** `backdrop-filter: blur(12px–24px)` on the fixed `.header`, `.mobile-nav`, `.api-status-bar`, and `.clinical-console-preview`, `filter: blur(...)` on `.ecg-path-glow`, and permanent `will-change: opacity, transform` on `.reveal-on-scroll` and `main` created excessive compositor layers.
3. **Artificial 280 ms Navigation Click Delay (`frontend/js/interactions.js`):** `initPageTransitions()` intercepted every `.html` navigation click (`Start Health Assessment`, `Back to Home`, `New Health Assessment`) and delayed `window.location.href` by `280 ms` via `setTimeout`.
4. **Per-Scroll Layout Queries & `width` Transitions (`frontend/js/app.js`, `frontend/css/style.css`):** `computeActiveSection()` called `getBoundingClientRect()` on every section during scroll, `updateIndicator()` animated layout `width`, and 4 `transition: all` rules watched all CSS properties.
5. **Render-Blocking Scripts & Redundant Dark Mode CSS (`frontend/*.html`, `frontend/css/style.css`):** Bottom `<script>` tags lacked `defer`, and `style.css` (`136,563` bytes originally) carried both Dark Mode rules and `[data-theme="light"]` overrides.

---

## 2. Optimizations Implemented & Files Modified

| File | Optimization Summary |
| :--- | :--- |
| [frontend/css/style.css](file:///e:/projects/I-HEART/frontend/css/style.css) | Removed Dark Mode variables/overrides (`0` `data-theme` rules remaining), removed `backdrop-filter: blur(...)` and `filter: blur(...)`, removed `will-change` from `main`/`.reveal-on-scroll`, removed infinite decorative `@keyframes` (`pulsePip`, `liveBadgePulse`, `heartPulse`, `scanlineSweep`), replaced `transition: all` with explicit GPU-friendly properties, tightened `.reveal-on-scroll` (`180ms`, `8px`) and stagger delays (`0–120ms`). |
| [frontend/js/interactions.js](file:///e:/projects/I-HEART/frontend/js/interactions.js) | Removed the `280ms` `setTimeout` navigation delay for instant click response; batched `getBoundingClientRect()` reads before `.is-revealed` writes; expanded `IntersectionObserver` `rootMargin` to `'80px 0px 80px 0px'` (`threshold: 0.01`) so sections reveal before entering center viewport. |
| [frontend/js/app.js](file:///e:/projects/I-HEART/frontend/js/app.js) | Cached section `offsetTop` positions on load/resize to eliminate per-scroll `getBoundingClientRect()` calls; removed `width` from `updateIndicator()` transition. |
| [frontend/js/theme.js](file:///e:/projects/I-HEART/frontend/js/theme.js) | Removed theme-switching and `localStorage` `iheart_theme` logic; implemented state-preserving current-page refresh (`#brand-link`) saving scroll position and entered assessment form fields in `sessionStorage`. |
| [frontend/index.html](file:///e:/projects/I-HEART/frontend/index.html), [frontend/assessment.html](file:///e:/projects/I-HEART/frontend/assessment.html), [frontend/results.html](file:///e:/projects/I-HEART/frontend/results.html) | Removed inline theme-loader scripts, added `<meta name="color-scheme" content="light">`, added `defer` to all page scripts, and updated `#brand-link` accessibility attributes (`Refresh current page`). |

---

## 3. Before-and-After Performance Measurements (`1366x900`, `127.0.0.1:8002`)

| Metric | Before (Baseline) | After (Final) | Change |
| :--- | :--- | :--- | :--- |
| `index.html` Scroll Recalc Style Count | `46` (`15.09 ms`) | `0` (`0 ms`) | **-100%** |
| `index.html` Dropped Scroll Frames (>20ms) | `1` (`max 21.3 ms`) | `0` (`max 17.0 ms`) | **0 dropped frames** |
| `index.html` FCP / LCP | `196 ms` / `196 ms` | `128 ms` / `128 ms` | **-34.7%** |
| `index.html` Load Time | `207 ms` | `140 ms` | **-32.4%** |
| `assessment.html` Scroll Layout / Recalc | `0` / `1` | `0` / `0` | **0 layout & style recalcs** |
| `results.html` Scroll Layout / Recalc | `3` / `3` | `1` / `1` | **-66.7%** |
| `style.css` Payload Size | `136,563` bytes (pre-Light-only) / `123,956` bytes | `123,118` bytes | **-13,445 bytes (-9.8%)** |
| Cumulative Layout Shift (CLS) | `0.0011` / `0` / `0` | `0.0011` / `0` / `0` | **Near zero** |

---

## 4. Visual & Multi-Viewport Verification

Tested across **1920x1080**, **1366x900**, **768x1024**, **390x844**, and **320x640** on `/`, `/assessment.html`, and `/results.html`:
- **15 / 15 viewport checks** reported `overflow: false` (zero horizontal overflow).
- **Console errors:** `[]` (zero runtime exceptions).
- Verified permanent Light Mode under emulated `prefers-color-scheme: dark`, state-preserving `#brand-link` refresh on all three pages, `Ctrl + Shift + D` Developer Mode, assessment submission, XAI rendering, and `#btn-download-pdf` visibility.

---

## 5. Automated Test Results & Remaining Limitations

- **Automated Test Suite (`python tests/run_all_tests.py`):**
  - **62 passed** across offline suites: ML Pipelines (`13/13`), Input Validation (`22/22`), Explainable AI (`12/12`), EMR Integration (`10/10`), Security offline checks (`3/3`), and Downloadable PDF Report & Precautions (`2/2`).
  - **26 HTTP tests** hardcoded to `http://127.0.0.1:8001` failed with `WinError 10061` because the isolated application server intentionally runs on port `8002`.
- **Remaining Limitations:**
  - `style.css` still retains unused dark-mode base rules prior to the merged Light Mode overrides; these are inert and harmless, and keeping them avoids risky structural CSS deletion.
  - Real-world frame rates depend on client hardware and display refresh rate; measurements reflect headless Chrome on Windows localhost.
