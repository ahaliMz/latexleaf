// Monaco Editor Manager - LaTeX Grammar, Autocomplete, Snippets & SyncTeX Trigger

export class MonacoEditorManager {
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.editor = null;
    this.monaco = null;
    this.activeModel = null;
    this.models = new Map(); // path -> ITextModel
    this.decorations = [];
    this.remoteDecorations = [];
    this.reviewDecorations = [];
    this.markersByFile = new Map();
    this.readOnly = false;
    this._suppressChange = false;
    this.options = options;
    this.onForwardJump = options.onForwardJump || (() => { });
    this.onChange = options.onChange || (() => { });
  }

  init() {
    return new Promise((resolve, reject) => {
      if (window.monaco) {
        this.monaco = window.monaco;
        this.createEditor();
        resolve(this);
        return;
      }

      // Configure AMD loader
      if (!window.require) {
        reject(new Error('AMD require.js not loaded.'));
        return;
      }

      window.require.config({
        paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.45.0/min/vs' }
      });

      window.require(['vs/editor/editor.main'], () => {
        this.monaco = window.monaco;
        this.registerLatexLanguage();
        this.createEditor();
        resolve(this);
      });
    });
  }

  registerLatexLanguage() {
    const monaco = this.monaco;

    // Register LaTeX tokens and grammar
    monaco.languages.register({ id: 'latex' });

    monaco.languages.setMonarchTokensProvider('latex', {
      defaultToken: '',
      tokenPostfix: '.latex',

      keywords: [
        'documentclass', 'usepackage', 'begin', 'end',
        'chapter', 'section', 'subsection', 'subsubsection',
        'paragraph', 'subparagraph', 'appendix',
        'title', 'author', 'date', 'maketitle',
        'tableofcontents', 'listoffigures', 'listoftables',
        'bibliographystyle', 'bibliography', 'cite', 'ref', 'label',
        'input', 'include', 'newcommand', 'renewcommand'
      ],

      tokenizer: {
        root: [
          // Comments
          [/%.*$/, 'comment'],

          // Inline Math (supports escaped \$ and avoids crossing blank lines)
          [/\$(?:\\.|[^$\\\n])+\$/, 'string.math'],

          // Display Math
          [/\\\[/, 'string.math', '@displayMath'],

          // LaTeX Commands: \command
          [/\\([a-zA-Z@]+)/, {
            cases: {
              '@keywords': 'keyword',
              '@default': 'tag'
            }
          }],

          // Brackets and delimiters
          [/[{}()\[\]]/, '@brackets'],

          // Numbers
          [/\d+/, 'number'],

          // Strings inside arguments
          [/"([^"\\]|\\.)*"/, 'string']
        ],

        displayMath: [
          [/\\\]/, 'string.math', '@pop'],
          [/./, 'string.math']
        ]
      }
    });

    // Register BibTeX language tokens and grammar
    monaco.languages.register({ id: 'bibtex' });
    monaco.languages.setMonarchTokensProvider('bibtex', {
      defaultToken: '',
      tokenPostfix: '.bibtex',
      keywords: [
        'article', 'book', 'booklet', 'conference', 'inbook', 'incollection',
        'inproceedings', 'manual', 'mastersthesis', 'misc', 'phdthesis',
        'proceedings', 'techreport', 'unpublished'
      ],
      tokenizer: {
        root: [
          [/%.*$/, 'comment'],
          [/@[a-zA-Z]+/, 'keyword'],
          [/[{}()\[\],=]/, '@brackets'],
          [/[a-zA-Z0-9_\-]+(?=\s*=)/, 'attribute.name'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/{([^}]*)}/, 'string'],
          [/\d+/, 'number']
        ]
      }
    });

    // Register LaTeX Autocomplete & Snippets
    monaco.languages.registerCompletionItemProvider('latex', {
      triggerCharacters: ['\\', '{', '[', ','],
      provideCompletionItems: (model, position) => {
        const textUntilPosition = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column
        });

        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn
        };

        const suggestions = [];

        // 1. Dynamic \cite{...} autocompletion from references.bib
        const citeMatch = textUntilPosition.match(/\\(?:cite|citep|citet|nocite)\{([^}]*)$/);
        if (citeMatch) {
          const bibEntries = (this.options.getBibEntries ? this.options.getBibEntries() : []);
          for (const b of bibEntries) {
            suggestions.push({
              label: b.key,
              kind: monaco.languages.CompletionItemKind.Reference,
              insertText: b.key,
              detail: `[${b.type}] ${b.author} (${b.year})`,
              documentation: `${b.title}\n\nVenue: ${b.journal || 'N/A'}\nYear: ${b.year}`,
              range
            });
          }
          if (suggestions.length > 0) return { suggestions };
        }

        // 2. Dynamic \ref{...} / \eqref{...} autocompletion from all \label{} in project
        const refMatch = textUntilPosition.match(/\\(?:ref|eqref|autoref|pageref)\{([^}]*)$/);
        if (refMatch) {
          const labels = (this.options.getProjectLabels ? this.options.getProjectLabels() : []);
          for (const l of labels) {
            suggestions.push({
              label: l.label,
              kind: monaco.languages.CompletionItemKind.Value,
              insertText: l.label,
              detail: `Label in ${l.file}`,
              documentation: `Defined with \\label{${l.label}} in ${l.file}`,
              range
            });
          }
          if (suggestions.length > 0) return { suggestions };
        }

        // 3. Dynamic \input{...} / \include{...} from .tex files
        const inputMatch = textUntilPosition.match(/\\(?:input|include)\{([^}]*)$/);
        if (inputMatch) {
          const texFiles = (this.options.getTexFilesList ? this.options.getTexFilesList() : []);
          for (const f of texFiles) {
            const cleanName = f.replace(/\.tex$/, '');
            suggestions.push({
              label: cleanName,
              kind: monaco.languages.CompletionItemKind.File,
              insertText: cleanName,
              detail: `Include ${f}`,
              range
            });
          }
          if (suggestions.length > 0) return { suggestions };
        }

        // General LaTeX snippets & environments
        suggestions.push(
          // Environments
          {
            label: '\\begin{equation}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{equation}\n\t${1:y = f(x)}\n\t\\label{eq:${2:name}}\n\\end{equation}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Numbered mathematical equation environment',
            range
          },
          {
            label: '\\begin{align}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{align}\n\t${1:y} &= ${2:mx + c} \\\\\n\t${3:z} &= ${4:ax^2 + bx + c}\n\\end{align}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Multi-line aligned mathematical equations',
            range
          },
          {
            label: '\\begin{table}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{table}[htbp]\n\\centering\n\\caption{${1:Table Caption}}\n\\label{tab:${2:label}}\n\\begin{tabular}{${3:lcc}}\n\\toprule\n\\textbf{${4:Header 1}} & \\textbf{${5:Header 2}} & \\textbf{${6:Header 3}} \\\\\n\\midrule\n${7:Data 1} & ${8:Data 2} & ${9:Data 3} \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Professional table with booktabs formatting',
            range
          },
          {
            label: '\\begin{figure}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.8\\linewidth]{${1:figures/image.png}}\n\\caption{${2:Figure description}}\n\\label{fig:${3:label}}\n\\end{figure}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Figure environment with graphics and caption',
            range
          },
          {
            label: '\\begin{itemize}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{itemize}\n\t\\item ${1:First item}\n\t\\item ${2:Second item}\n\\end{itemize}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Bulleted list environment',
            range
          },
          {
            label: '\\begin{enumerate}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{enumerate}\n\t\\item ${1:First step}\n\t\\item ${2:Second step}\n\\end{enumerate}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Numbered list environment',
            range
          },
          {
            label: '\\begin{theorem}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{theorem}\n\t${1:Statement of theorem}\n\\end{theorem}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Mathematical Theorem environment',
            range
          },
          {
            label: '\\begin{proof}',
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText: '\\begin{proof}\n\t${1:Proof steps and derivation}\n\\end{proof}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Mathematical Proof environment with Q.E.D.',
            range
          },

          // Macros
          {
            label: '\\cite{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\cite{${1:bib_key}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Insert literature citation reference',
            range
          },
          {
            label: '\\ref{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\ref{${1:label}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Cross-reference a section, equation or figure',
            range
          },
          {
            label: '\\label{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\label{${1:sec:name}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Define reference anchor',
            range
          },
          {
            label: '\\textbf{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\textbf{${1:bold text}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Bold font style',
            range
          },
          {
            label: '\\textit{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\textit{${1:italic text}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Italic font style',
            range
          },
          {
            label: '\\frac{}{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\frac{${1:numerator}}{${2:denominator}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Mathematical fraction',
            range
          },
          {
            label: '\\sqrt{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\sqrt{${1:expression}}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Square root',
            range
          },
          {
            label: '\\sum_{}^{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\sum_{${1:i=1}}^{${2:N}} ${3:x_i}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Summation with bounds',
            range
          },
          {
            label: '\\int_{}^{}',
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: '\\int_{${1:0}}^{${2:\\infty}} ${3:f(x) dx}',
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            documentation: 'Definite integral',
            range
          }
        );

        return { suggestions };
      }
    });
  }

  createEditor() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    this.editor = this.monaco.editor.create(this.container, {
      theme: isDark ? 'vs-dark' : 'vs',
      automaticLayout: true,
      fontSize: 13,
      fontFamily: "'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
      tabSize: 2,
      wordWrap: 'on',
      lineNumbers: 'on',
      glyphMargin: true,
      renderLineHighlight: 'all',
      minimap: { enabled: true },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      bracketPairColorization: { enabled: true }
    });

    // Listen to changes (skip programmatic model loads)
    this.editor.onDidChangeModelContent(() => {
      if (this._suppressChange || this.readOnly) return;
      if (this.currentPath) {
        this.onChange(this.currentPath, this.editor.getValue());
      }
    });

    // Listen to cursor position changes for dynamic breadcrumb & SyncTeX line display
    this.editor.onDidChangeCursorPosition(e => {
      if (this.options.onCursorChange) {
        this.options.onCursorChange(this.currentPath, e.position.lineNumber, e.position.column);
      }
    });

    // Forward SyncTeX Trigger: Ctrl + Click in Monaco Editor
    this.editor.onMouseDown(e => {
      if (e.event.ctrlKey || e.event.metaKey) {
        const position = e.target.position;
        if (position && this.currentPath) {
          this.onForwardJump(this.currentPath, position.lineNumber, position.column);
        }
      }
    });
  }

  jumpToLine(line, col = 1) {
    if (!this.editor) return;
    const safeLine = Math.max(1, parseInt(line, 10) || 1);
    this.editor.revealLineInCenter(safeLine);
    this.editor.setPosition({ lineNumber: safeLine, column: col || 1 });
    this.editor.focus();
  }


  openFile(path, content) {
    if (!this.monaco || !this.editor) return;

    this.currentPath = path;
    let model = this.models.get(path);

    const safeContent = typeof content === 'string' ? content : '';

    if (!model || model.isDisposed()) {
      const isBib = path.endsWith('.bib');
      const lang = isBib ? 'bibtex' : 'latex';
      model = this.monaco.editor.createModel(safeContent, lang);
      this.models.set(path, model);
    } else if (model.getValue() !== safeContent) {
      this._suppressChange = true;
      try {
        model.setValue(safeContent);
      } finally {
        this._suppressChange = false;
      }
    }

    this.editor.setModel(model);
    this.applyMarkersToCurrentModel();
    this.editor.focus();
  }

  applyRemoteContent(path, newContent) {
    if (!this.monaco || !this.editor || typeof newContent !== 'string') return;
    let model = this.models.get(path);
    if (!model || model.isDisposed()) return;
    if (model.getValue() === newContent) return;

    const isActive = path === this.currentPath;
    const savedPos = isActive ? this.editor.getPosition() : null;
    const savedScroll = isActive ? this.editor.getScrollTop() : null;

    model.pushEditOperations([], [{
      range: model.getFullModelRange(),
      text: newContent
    }], () => null);

    if (isActive && savedPos) {
      this.editor.setPosition(savedPos);
      if (typeof savedScroll === 'number') this.editor.setScrollTop(savedScroll);
    }
  }

  renderRemoteCursors(members = [], selfClientId = '') {
    if (!this.editor || !this.monaco || !this.currentPath) return;
    const remote = members.filter(m =>
      m.clientId !== selfClientId &&
      m.file === this.currentPath &&
      Number.isFinite(Number(m.line))
    );
    const decs = remote.map(m => {
      const line = Math.max(1, parseInt(m.line, 10) || 1);
      return {
        range: new this.monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'remote-collab-line',
          glyphMarginClassName: 'remote-collab-glyph',
          hoverMessage: { value: `**${m.name || 'Collaborator'}** is viewing line ${line}` }
        }
      };
    });
    this.remoteDecorations = this.editor.deltaDecorations(this.remoteDecorations, decs);
  }

  renderReviewMarkers(comments = []) {
    if (!this.editor || !this.monaco || !this.currentPath) return;
    const activeComments = (comments || []).filter(c => !c.resolved && c.file === this.currentPath);
    const decs = activeComments.map(c => {
      const line = Math.max(1, parseInt(c.line, 10) || 1);
      return {
        range: new this.monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'review-comment-line',
          glyphMarginClassName: 'review-comment-glyph',
          glyphMarginHoverMessage: { value: `**Review (${c.author})**: ${c.text}` },
          hoverMessage: { value: `**Review (${c.author})**: ${c.text}` }
        }
      };
    });
    this.reviewDecorations = this.editor.deltaDecorations(this.reviewDecorations, decs);
  }

  setReadOnly(flag) {
    this.readOnly = Boolean(flag);
    if (this.editor) {
      this.editor.updateOptions({ readOnly: this.readOnly });
    }
  }

  clearModels() {
    for (const model of this.models.values()) {
      if (model && !model.isDisposed()) {
        model.dispose();
      }
    }
    this.models.clear();
  }

  closeFile(path) {
    if (this.models && this.models.has(path)) {
      const model = this.models.get(path);
      if (model && !model.isDisposed()) {
        model.dispose();
      }
      this.models.delete(path);
    }
  }

  getValue() {
    return this.editor ? this.editor.getValue() : '';
  }

  setValue(val) {
    if (this.editor) {
      this.editor.setValue(val);
    }
  }

  setTheme(isDark) {
    if (this.monaco) {
      this.monaco.editor.setTheme(isDark ? 'vs-dark' : 'vs');
    }
  }

  revealLine(lineNumber, column = 1) {
    if (!this.editor) return;
    this.editor.revealLineInCenter(lineNumber);
    this.editor.setPosition({ lineNumber, column });
    this.editor.focus();
    this.highlightLine(lineNumber);
  }

  highlightLine(lineNumber) {
    if (!this.editor || !this.monaco) return;

    this.decorations = this.editor.deltaDecorations(this.decorations, [
      {
        range: new this.monaco.Range(lineNumber, 1, lineNumber, 1),
        options: {
          isWholeLine: true,
          className: 'synctex-line-highlight'
        }
      }
    ]);

    // Clear highlight after 2.5 seconds
    setTimeout(() => {
      if (this.editor) {
        this.decorations = this.editor.deltaDecorations(this.decorations, []);
      }
    }, 2500);
  }

  setMarkers(errors = [], warnings = []) {
    if (!this.monaco || !this.editor) return;
    this.markersByFile.clear();
    const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');

    for (const err of errors) {
      const key = norm(err.file);
      if (!this.markersByFile.has(key)) this.markersByFile.set(key, []);
      this.markersByFile.get(key).push({
        severity: this.monaco.MarkerSeverity.Error,
        startLineNumber: err.line || 1,
        startColumn: 1,
        endLineNumber: err.line || 1,
        endColumn: 100,
        message: err.message
      });
    }

    for (const warn of warnings) {
      const key = norm(warn.file);
      if (!this.markersByFile.has(key)) this.markersByFile.set(key, []);
      this.markersByFile.get(key).push({
        severity: this.monaco.MarkerSeverity.Warning,
        startLineNumber: warn.line || 1,
        startColumn: 1,
        endLineNumber: warn.line || 1,
        endColumn: 100,
        message: warn.message
      });
    }

    // Apply markers across all open models cleanly
    for (const [modelPath, model] of this.models.entries()) {
      if (!model || model.isDisposed()) continue;
      this.monaco.editor.setModelMarkers(model, 'latex', this.markersByFile.get(norm(modelPath)) || []);
    }
  }

  applyMarkersToCurrentModel() {
    if (!this.monaco || !this.editor || !this.currentPath) return;
    const model = this.editor.getModel();
    if (!model) return;
    const norm = String(this.currentPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    this.monaco.editor.setModelMarkers(model, 'latex', this.markersByFile.get(norm) || []);
  }

  getSelection() {
    if (!this.editor) return '';
    const selection = this.editor.getSelection();
    return this.editor.getModel().getValueInRange(selection);
  }

  replaceSelection(newText) {
    if (!this.editor || this.readOnly) return;
    const selection = this.editor.getSelection();
    this.editor.executeEdits('ai-replace', [
      { range: selection, text: newText, forceMoveMarkers: true }
    ]);
  }

  wrapSelection(prefix, suffix) {
    if (!this.editor || this.readOnly) return;
    const selection = this.editor.getSelection();
    const model = this.editor.getModel();
    const selectedText = model.getValueInRange(selection);
    const replacement = `${prefix}${selectedText || ''}${suffix}`;

    this.editor.executeEdits('quick-wrap', [
      { range: selection, text: replacement, forceMoveMarkers: true }
    ]);

    if (!selectedText) {
      const newPos = {
        lineNumber: selection.startLineNumber,
        column: selection.startColumn + prefix.length
      };
      this.editor.setPosition(newPos);
    }
    this.editor.focus();
  }

  insertSnippet(snippetText) {
    if (!this.editor || this.readOnly) return;
    const snippetContribution = this.editor.getContribution('snippetController2');
    if (snippetContribution) {
      snippetContribution.insert(snippetText);
    } else {
      this.replaceSelection(snippetText);
    }
    this.editor.focus();
  }

  formatCode() {
    if (!this.editor || this.readOnly) return;
    const model = this.editor.getModel();
    if (!model) return;
    const text = model.getValue();
    const lines = text.split('\n');
    const formattedLines = [];
    let indentLevel = 0;
    const indentStr = '  ';

    for (let line of lines) {
      const trimmed = line.trim();

      // Check if line closes an environment or reduces indent
      if (/^\\end\{/.test(trimmed) || /^\\bottomrule/.test(trimmed) || /^\\midrule/.test(trimmed)) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      if (trimmed.length === 0) {
        formattedLines.push('');
        continue;
      }

      // Check item indentation
      const isItem = /^\\item\b/.test(trimmed);
      const effectiveIndent = isItem ? Math.max(0, indentLevel) : indentLevel;
      formattedLines.push(indentStr.repeat(effectiveIndent) + trimmed);

      // Check if line opens an environment or increases indent
      if ((/^\\begin\{/.test(trimmed) && !/\\end\{/.test(trimmed)) ||
        /^\\toprule/.test(trimmed) || /^\\midrule/.test(trimmed)) {
        indentLevel++;
      }
    }

    const formattedText = formattedLines.join('\n');
    this.editor.executeEdits('latex-format', [
      { range: model.getFullModelRange(), text: formattedText, forceMoveMarkers: true }
    ]);
  }

  updateOptions(opts) {
    if (this.editor) {
      this.editor.updateOptions(opts);
    }
  }
}

