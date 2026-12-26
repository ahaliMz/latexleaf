# Latexleaf — Collaborative LaTeX Academic Studio

A full-stack Overleaf-style LaTeX studio built with Monaco Editor, PDF.js, in-browser vector PDF compilation (`pdf-lib`), coordinate-accurate SyncTeX, academic templates (PRL, IEEE, BUBT/BAETE Thesis), live DOI/arXiv/CrossRef bibliography lookup, SSE peer collaboration, and a zero-dependency Node.js backend.

## Project Structure

```text
latexleaf/
├── index.html                 # Main 3-pane LaTeX Studio
├── landing.html               # Product landing page & .edu student tier signup
├── serve.js                   # Full-stack HTTP + SSE + API server (port 3000)
├── css/
│   └── studio.css             # Studio design system (Light & Dark themes)
├── js/
│   ├── app.js                 # Application controller & UI orchestration
│   ├── editor_monaco.js       # Monaco LaTeX/BibTeX syntax, cursors, review markers
│   ├── compiler_client.js     # Server compiler client + pdf-lib vector PDF & SyncTeX
│   ├── pdf_viewer.js          # PDF.js renderer, search navigation, pan & SyncTeX
│   ├── synctex_engine.js      # Bidirectional editor <-> PDF coordinate mapping
│   ├── log_parser.js          # LaTeX stdout/log error & warning extractor
│   ├── file_manager.js        # Multi-project store sync, folders, history & ZIP export
│   ├── academic_hub.js        # DOI / arXiv / CrossRef importer & BibTeX builder
│   ├── templates.js           # Built-in PRL, IEEE & BUBT Thesis templates
│   ├── ai_compositor.js       # Live Gemini/OpenAI LLM & local math/table tools
│   ├── auth_service.js        # Auth, recovery key & .edu student tier verification
│   └── icons.js               # Iconsax icon mappings
└── server/
    ├── store.js               # Persistent JSON store, scrypt auth, role access control
    ├── tex_runner.js          # Multi-pass TeX Live + BibTeX/Biber & SyncTeX runner
    ├── academic_service.js    # Live doi.org, arXiv & CrossRef API client
    ├── ai_service.js          # Gemini & OpenAI LaTeX composition endpoint
    └── package.json
```

## Quick Start

```bash
node serve.js
```

Open [http://localhost:3000](http://localhost:3000) in your browser (or `http://localhost:3000/landing.html` for the landing page).

- **Zero external dependencies** for the Node server; built-in browser vector PDF compilation works out of the box.
- **Native TeX Live (optional):** If `pdflatex` / `xelatex` / `lualatex` and `bibtex` are installed on `PATH`, the server compiles natively with multi-pass cross-references and `.synctex.gz`.
- **Live AI Compositor (optional):** Configure a Gemini or OpenAI API key inside the AI Compositor drawer (or `GEMINI_API_KEY` / `OPENAI_API_KEY` env vars).
