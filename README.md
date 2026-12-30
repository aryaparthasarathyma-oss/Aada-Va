# Aada Va

Local sports community web app for **Triplicane, Chennai** — discover, join, host, and manage neighborhood sessions across **Football**, **Badminton**, **Pickleball**, and **Cricket**.

## Features
- **Explore:** Live search (venue, sport, host), sport filter chips with live counts, session cards with progress bars, and empty/offline/no-slots states.
- **Session Details & Join Flow:** Sport hero artwork, inline SVG street map of Triplicane with pulsing venue pin, **Open in Google Maps**, player login memory (**Name + 10-digit Mobile Number**), UPI QR (`128px`) with copy buttons, and strict Cash-mode isolation (hides all UPI/QR details).
- **Host a Game (Create & Edit):** 2×2 sport selector, Triplicane venue dropdown with highlighted Close pill + outside-click/`Escape` dismissal, custom Calendar Popover date picker, 3-column scroll wheel Start Time picker, `1 hr / 1.5 hrs / 2 hrs` Duration selector, live cost-per-player split, and custom QR upload.
- **My Sessions & Host Management:** Collapsed-by-default Previous Sessions accordion, single-line hosted action rows, live `Total Collected` / `Outstanding` stats, segmented collection bar, and per-player `Paid | Pending | Cash` toggles.
- **Themes:** Toggle seamlessly between **Modern Minimal remix** (Light, `#3b82f6`) and **baroworks** (Dark, `#e3af35` gold).
- **Typography:** Wide sans-serif titles (**Horizon** / **Unbounded**) paired with **Nunito Sans** (`400` / `600`).
- **Navigation:** Floating Instagram-style frosted bottom pill navigation across mobile, tablet, and desktop.
- **Self-Contained:** Zero backend, zero build step — all state persisted in `localStorage`.

## Running Locally
Open `index.html` (or the single-file bundle `aada-va-standalone.html`) directly in any modern browser.
