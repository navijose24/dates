# PaperDesk — Physical Desk Calendar

A tactile, physical-stationery-inspired calendar web app with freehand pen drawing over dates, date cutting/crossing-off, auto-saved day notes, reminders, live countdowns, month folder tabs, and SQLite persistence.

Zero external dependencies — powered by Node.js built-in `node:http` and `node:sqlite`.

## Requirements

- **Node.js v24+** (uses built-in `node:sqlite`)

## Quick Start

```bash
npm start
```

Then open [http://127.0.0.1:3456](http://127.0.0.1:3456) in your browser.

To run on a custom port:

```bash
PORT=4000 npm start
```

## Features

- **Pen & Eraser Tools (`P` / `E`)**: Draw freehand ink directly over any date cell with 5 ink colors, 3 nib sizes (`S`, `M`, `L`), stroke-by-stroke erasing, and `Ctrl+Z` undo. Strokes are normalized per date cell so drawings stay aligned across responsive resizing and persist in SQLite.
- **Cut / Cross-Off Dates (`C`)**: Mark dates as done/passed using `✕ Cross`, `/ Slash`, or `✂ Tear` styles from the toolbelt or the Day Dossier card.
- **Day Dossier Card**: Click any date (`V`) to write auto-saved lined-paper notes, add a handwritten tag/mood, or apply stamps (`★`, `♥`, `✓`, `!`, `🎂`, `✈`, `☕`).
- **Reminders**: Add timed or untimed reminders per date, check them off, view upcoming reminders across the calendar, and receive in-app toast alerts (plus optional browser notifications).
- **Live Countdowns**: Pin countdowns to target dates/times with a live `D : H : M : S` ticker on the paperclipped Polaroid slip and badges on the calendar grid.
- **Walnut Month Folder Drawer**: Switch months via the 12 colored cardstock folder tabs (`JAN`–`DEC`), each showing tucked paper slips for months with saved notes, reminders, countdowns, or ink.
- **Themes & Motion Controls**: Switch between `Forest`, `Cream`, and `Slate` desk palettes, and toggle animation levels (`Motion: Full`, `Subtle`, `Off`) alongside `prefers-reduced-motion` support.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `V` | Select / Write mode |
| `P` | Pen drawing mode |
| `E` | Stroke eraser mode |
| `C` | Cut / cross-off date mode |
| `Ctrl+Z` / `Cmd+Z` | Undo last ink stroke |

## Project Structure

```text
├── server.mjs           # HTTP server + SQLite schema & REST API
├── public/
│   ├── index.html       # Desk layout, toolbelt, dossier card, month folder rack
│   ├── styles.css       # Stationery themes, responsive layout, motion modes
│   └── app.js           # Calendar rendering, normalized ink canvas, DB sync
├── test/
│   └── api.test.mjs     # API & SQLite persistence verification
├── data/
│   └── calendar.db      # Auto-created SQLite database (git-ignored)
└── package.json
```

## Tests

```bash
npm test
```

## Hosting on Render

This repo includes [render.yaml](render.yaml) and [.node-version](.node-version) (`24`).

1. Push this repo to GitHub/GitLab.
2. In Render, choose **New + → Blueprint** (or **Web Service**) and connect the repo.
   - **Build Command**: `echo No build step needed`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
   - **Environment**: `NODE_VERSION=24`

> **Important note about SQLite on Render Free tier:** Render's free web services use an ephemeral filesystem, so `data/calendar.db` resets when the container spins down or redeploys. To keep your notes and drawings permanently on Render, attach a **Render Disk** (paid tier, e.g. mounted at `/var/data`) and set `DATA_DIR=/var/data`, or let us swap the storage layer to an external hosted DB (like Turso or Neon/Supabase Postgres).

