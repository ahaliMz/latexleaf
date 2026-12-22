# Latexleaf — Collaborative LaTeX Academic Studio

A clean, browser-based Overleaf-style LaTeX studio built with Monaco Editor, PDF.js, in-browser vector PDF compilation (`pdf-lib`), bidirectional SyncTeX, academic templates (PRL, IEEE, BUBT/BAETE Thesis), and a zero-dependency Node.js TeX Live compiler server.

## Project Structure

```text
latexleaf/
├── index.html                 # Main 3-pane LaTeX Studio
├── landing.html               # Product landing page & .edu student tier signup
├── serve.js                   # Static HTTP dev server (port 3000)
├── css/
│   └── studio.css             # Studio design system (Light & Dark themes)
├── js/
│   ├── app.js                 # Application controller & UI orchestration
│   ├── editor_monaco.js       # Monaco LaTeX/BibTeX syntax & autocomplete
│   ├── compiler_client.js     # Server compiler client + pdf-lib browser engine
│   ├── pdf_viewer.js          # PDF.js renderer, search, zoom & SyncTeX pulse
│   ├── synctex_engine.js      # Bidirectional editor <-> PDF coordinate mapping
│   ├── log_parser.js          # LaTeX stdout/log error & warning extractor
│   ├── file_manager.js        # Virtual filesystem, history, reviews & PKZip export
│   ├── templates.js           # Built-in PRL, IEEE & BUBT Thesis templates
│   ├── ai_compositor.js       # Academic rephrase, humanizer & Monaco diff viewer
│   ├── auth_service.js        # Local / Firebase auth + .edu tier detection
│   ├── firebase_config.js     # Firebase project configuration placeholder
│   └── icons.js               # Crisp inline SVG icon set
└── server/
    ├── package.json
    └── compiler_server.js     # Optional local TeX Live + SyncTeX server (port 4000)
```

## Quick Start

1. **Start the Studio UI:**
   ```bash
   node serve.js
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser. Without any TeX installation, Latexleaf automatically compiles projects into vector PDFs right inside the browser.

2. **(Optional) Start the Local TeX Live Compiler Server:**
   If you have TeX Live (`pdflatex`, `xelatex`, or `lualatex`) installed in your `PATH`:
   ```bash
   cd server
   npm start
   ```
   The studio will automatically detect `http://localhost:4000/api/health` and use native TeX compilation + `.synctex.gz` parsing.
