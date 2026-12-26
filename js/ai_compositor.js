// AI Compositor & LaTeX Structural Tools with Side-by-Side Monaco Diff Viewer
// Connects to /api/ai/compose (Gemini / OpenAI) for real LLM editing, plus deterministic LaTeX table & equation formatters.

const AI_SETTINGS_KEY = 'latexleaf_ai_settings';

export class AICompositor {
  constructor(options = {}) {
    this.monaco = null;
    this.diffEditor = null;
    this.currentOriginal = '';
    this.currentModified = '';
    this.onApplyDiff = options.onApplyDiff || (() => {});
    this.settings = this.loadSettings();
  }

  loadSettings() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(AI_SETTINGS_KEY);
        if (raw) return JSON.parse(raw);
      }
    } catch {}
    return { provider: 'gemini', apiKey: '', model: '' };
  }

  saveSettings({ provider, apiKey, model }) {
    this.settings = {
      provider: provider || 'gemini',
      apiKey: (apiKey || '').trim(),
      model: (model || '').trim()
    };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(this.settings));
      }
    } catch {}
  }

  hasClientKey() {
    return Boolean(this.settings?.apiKey);
  }

  setMonaco(monacoInstance) {
    this.monaco = monacoInstance;
  }

  async compose({ action, text, customPrompt = '' }) {
    try {
      const res = await fetch('/api/ai/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          text,
          customPrompt,
          provider: this.settings.provider,
          apiKey: this.settings.apiKey,
          model: this.settings.model
        })
      });
      const data = await res.json();
      if (data.success && data.output) {
        return { success: true, output: data.output, mode: 'live-ai', provider: data.provider };
      }

      if (data.needsApiKey) {
        // Structural tools (equation / tabular data parsing) work deterministically without inventing data
        if (action === 'equation') {
          return { success: true, output: this.formatEquation(text), mode: 'deterministic' };
        }
        if (action === 'table') {
          return { success: true, output: this.parseDataToLatexTable(text), mode: 'deterministic' };
        }
        return { success: false, needsApiKey: true, message: data.message };
      }

      return { success: false, message: data.message || 'AI composition failed.' };
    } catch (err) {
      if (action === 'equation') return { success: true, output: this.formatEquation(text), mode: 'deterministic' };
      if (action === 'table') return { success: true, output: this.parseDataToLatexTable(text), mode: 'deterministic' };
      return { success: false, message: err.message || 'Unable to reach AI server.' };
    }
  }

  // Deterministic Equation Formatter (never alters math expressions)
  formatEquation(rawMath) {
    const clean = String(rawMath || '')
      .trim()
      .replace(/^\\begin\{equation\*?\}\s*/, '')
      .replace(/\s*\\end\{equation\*?\}$/, '')
      .replace(/^\$\$\s*|\s*\$\$$/g, '')
      .trim();

    if (clean.includes('\n') || clean.includes('\\\\')) {
      const lines = clean.split('\n').map(l => l.trim()).filter(Boolean).join(' \\\\\n    ');
      return `\\begin{align}\n    ${lines}\n\\end{align}`;
    }

    return `\\begin{equation}\n    ${clean || '% enter equation'}\n    \\label{eq:new_equation}\n\\end{equation}`;
  }

  // Deterministic Data-to-LaTeX Table Converter (parses real CSV, TSV, or Markdown pipe rows)
  parseDataToLatexTable(rawInput) {
    const lines = String(rawInput || '')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !/^\|?[\s:-]+\|[\s|:-]*$/.test(l));

    let rows = [];
    if (lines.length > 0) {
      const sample = lines[0];
      const sep = sample.includes('\t') ? '\t' : sample.includes('|') ? '|' : sample.includes(',') ? ',' : null;
      if (sep) {
        rows = lines.map(line => {
          let cells = line.split(sep).map(c => c.trim());
          if (sep === '|') {
            if (cells[0] === '') cells.shift();
            if (cells[cells.length - 1] === '') cells.pop();
          }
          return cells;
        }).filter(r => r.length > 1);
      }
    }

    if (rows.length === 0) {
      return `\\begin{table}[htbp]\n\\centering\n\\caption{Table Caption}\n\\label{tab:data}\n\\begin{tabular}{lcc}\n\\toprule\n\\textbf{Column 1} & \\textbf{Column 2} & \\textbf{Column 3} \\\\\n\\midrule\n & & \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}`;
    }

    const colCount = Math.max(...rows.map(r => r.length));
    const colSpec = 'l' + 'c'.repeat(Math.max(0, colCount - 1));
    const header = rows[0].map(h => `\\textbf{${h}}`).join(' & ') + ' \\\\';
    const bodyRows = rows.slice(1).map(r => {
      const padded = [...r];
      while (padded.length < colCount) padded.push('');
      return padded.join(' & ') + ' \\\\';
    });

    return `\\begin{table}[htbp]\n\\centering\n\\caption{Table Caption}\n\\label{tab:data}\n\\begin{tabular}{${colSpec}}\n\\toprule\n${header}\n\\midrule\n${bodyRows.join('\n') || ' & '.repeat(colCount - 1) + ' \\\\'}\n\\bottomrule\n\\end{tabular}\n\\end{table}`;
  }

  // Legacy helper kept for pure-JS unit imports
  humanizePass(text) {
    return String(text || '')
      .replace(/\b(delves into|delve into)\b/gi, 'investigates')
      .replace(/\b(in the realm of)\b/gi, 'in')
      .replace(/\b(plays a (crucial|vital|pivotal) role in)\b/gi, 'is essential for')
      .replace(/\b(it is important to note that|it should be noted that)\b/gi, 'notably,');
  }

  openDiffModal(originalText, modifiedText, modalOverlay, diffContainerEl) {
    if (!this.monaco) return;

    this.currentOriginal = originalText;
    this.currentModified = modifiedText;
    modalOverlay.classList.add('open');

    if (!this.diffEditor) {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      this.diffEditor = this.monaco.editor.createDiffEditor(diffContainerEl, {
        theme: isDark ? 'vs-dark' : 'vs',
        readOnly: true,
        automaticLayout: true,
        renderSideBySide: true,
        fontSize: 13,
        fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace",
        scrollBeyondLastLine: false
      });
    } else {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      this.monaco.editor.setTheme(isDark ? 'vs-dark' : 'vs');
    }

    const prevModel = this.diffEditor.getModel();
    const originalModel = this.monaco.editor.createModel(originalText, 'latex');
    const modifiedModel = this.monaco.editor.createModel(modifiedText, 'latex');

    this.diffEditor.setModel({
      original: originalModel,
      modified: modifiedModel
    });

    if (prevModel) {
      try { prevModel.original?.dispose(); } catch {}
      try { prevModel.modified?.dispose(); } catch {}
    }
  }

  acceptDiff(modalOverlay) {
    this.onApplyDiff(this.currentModified);
    this.closeDiffModal(modalOverlay);
  }

  closeDiffModal(modalOverlay) {
    modalOverlay.classList.remove('open');
  }
}
