# Latexleaf — how we build it

A browser LaTeX studio: Overleaf-style editor + live proof + AI compositor + Humanize. Aimed at Bangla/English thesis students (BUBT first), not at replacing Overleaf collaboration.

Overleaf compiles. Latexleaf also *writes with you*, then strips the ChatGPT smell before the text hits the PDF.

---

## 1. What the user actually does

Open a project → type in `chapter1.tex` → select a weak paragraph → ask the compositor (“expand this with a BAETE framing, no new citations”) → output lands in a query drawer, not straight into the file → **Humanize** → **Insert at cursor** → **Compile proof** → download PDF.

Humanize is a separate pass on purpose. Generation and “make it sound like a student” are different jobs. Mixing them makes the model invent facts while it rewrites.

---

## 2. Three panes, two materials

```
┌──────────┬────────────────────────────┬─────────────────────┐
│ type     │  source (ink)              │  proof (paper)      │
│ case     │  chapter1.tex              │  compiled page      │
│          │                            ├─────────────────────┤
│ main.tex │                            │  queries            │
│ ch1.tex  │                            │  AI + Humanize      │
│ refs.bib │                            │                     │
└──────────┴────────────────────────────┴─────────────────────┘
```

Left: files (a type case). Centre: source on an ink-dark field. Right: the page on uncoated paper, with AI as copyeditor queries in the margin — not a floating chatbot.

---

## 3. Stack (real product, on your PC)

This Claude workspace cannot `npm install` and cannot call an LLM API. The real app runs locally on your machine.

```
latexleaf/
  apps/web        Vite + React
                  Monaco (LaTeX), PDF.js, split panes
  apps/api        Fastify + SQLite (Postgres later)
  apps/worker     isolated latexmk / pdflatex jobs
  prompts/        assistant.md, humanize.md
  templates/      bubt-thesis/, ieee-conference/
```

| Piece | Choice | Why |
|---|---|---|
| Editor | Monaco | Overleaf-class editing, LaTeX grammar, go-to-line from log |
| Proof | PDF.js | real pages, not HTML pretending |
| Compile | TeX Live in Docker, `latexmk -pdf` | matches BUBT templates (`xelatex` if Bangla fonts) |
| AI | one provider via env key (Claude / OpenAI / Gemini) | swap later; keep prompts in repo |
| DB | SQLite | one-user MVP; files + compile log + chat |
| Auth | none in MVP | localhost only |

---

## 4. API (MVP)

```
POST /api/projects
GET  /api/projects/:id/files
PUT  /api/files/:id                  { content }
POST /api/compile                    { projectId }  → jobId
GET  /api/compile/:id                { status, log, errors[] }
GET  /api/compile/:id/pdf
POST /api/ai/chat                    { projectId, selection, instruction, file }
POST /api/ai/humanize                { text, strength: 0|1|2 }
```

Compile is async. Worker writes `out/jobId/main.pdf` + parsed log (`file:line: message`). Editor jumps to the line when you click an error.

AI chat **never writes the file**. It returns a draft. Insert is a user click. That is the safety rail for a thesis.

---

## 5. Two prompts, not one

**Assistant** — LaTeX-aware. Emits LaTeX, not Markdown. Uses the open file + selection as context. Refuses to invent citations; inserts `\cite{TODO:key}` and says so. British spelling. Can take Bangla instruction and answer in academic English.

**Humanize** — no new claims, no new citations, no new numbers. Kills stock phrases (*delves into, in the realm of, plays a crucial role, it is important to note*). Varies sentence length. Allows a hedge where the original over-claimed. Keeps `\cite{}` untouched.

Strength: 0 light (phrases only), 1 default (rhythm + phrases), 2 aggressive (paragraph rebuild, still same facts).

---

## 6. Data (SQLite)

`projects(id, name, template, engine)` — engine is `pdflatex` | `xelatex`.

`files(id, project_id, path, content, updated_at)` — path like `chapters/chapter1.tex`.

`compiles(id, project_id, status, log, pdf_path, started_at, finished_at)`.

`messages(id, project_id, role, body, created_at)` — the query drawer.

---

## 7. Build in four slices

**Slice 0 — this prototype.** Clickable UI, fake compile (HTML page from a few macros), canned AI, local humanize rules. No server.

**Slice 1 — local compile.** React + Monaco + Fastify + Docker TeX. Open a folder, edit, `latexmk`, PDF.js. No AI. This is the spine. If compile is slow or ugly, the rest does not matter.

**Slice 2 — AI insert.** `POST /ai/chat` with selection + file. Draft in the query drawer. Insert / replace / discard.

**Slice 3 — Humanize + templates.** Second prompt. BUBT thesis skeleton and IEEE conference skeleton as start-from templates. `.bib` file in the type case.

Do not start with collab, comments, or history. That is Overleaf’s job.

---

## 8. What this prototype fakes vs what is real later

| In the HTML demo | Later, on your PC |
|---|---|
| `<textarea>` | Monaco |
| HTML “paper” from `\title` `\section` | real `pdflatex` → PDF.js |
| canned compositor replies | LLM API |
| regex humanize | LLM humanize + regex pre-pass |
| three hardcoded files | SQLite + disk |
| no save | PUT file on debounce |

---

## 9. First real-world setup (when you are ready)

1. Install Node 20, Docker, TeX Live (or use a `texlive/texlive` image).
2. `apps/worker` mounts a temp dir, runs `latexmk -pdf -interaction=nonstopmode`, 30s timeout, 50MB output cap.
3. Put `ANTHROPIC_API_KEY` (or whatever provider) in `.env`. Never in the frontend.
4. Bangla body text → `xelatex` + a Noto Serif Bengali path in the template. `pdflatex` will eat the glyphs.

---

## 10. Name and visual rule (keep this)

**Latexleaf.** Ink-dark source, paper-light proof, brass/emerald for the one primary action (Compile). AI lives in the margin as queries, not as a chat bubble stack. Humanize is “set it in human type,” not a magic wand.
