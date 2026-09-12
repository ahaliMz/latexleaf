// Monaco Editor Manager - LaTeX Grammar, Autocomplete, Snippets & SyncTeX Trigger

export class MonacoEditorManager {
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.editor = null;
    this.monaco = null;
    this.activeModel = null;
    this.models = new Map(); // path -> ITextModel
    this.decorations = [];
    this.options = options;
    this.onForwardJump = options.onForwardJump || (() => {});
    this.onChange = options.onChange || (() => {});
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

          // Inline Math
          [/\$([^$]+)\$/, 'string.math'],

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

    // Listen to changes
    this.editor.onDidChangeModelContent(() => {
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
    } else {
      if (model.getValue() !== safeContent) {
        model.setValue(safeContent);
      }
    }

    this.editor.setModel(model);
    this.renderOverleafPRLDecorations();
    if (path.includes('thresholds.tex')) {
      setTimeout(() => {
        if (this.editor) {
          this.editor.revealLineInCenter(44);
        }
      }, 80);
    }
    this.editor.focus();
  }

  renderOverleafPRLDecorations() {
    if (!this.monaco || !this.editor) return;

    if (this.currentPath && this.currentPath.includes('thresholds.tex')) {
      const model = this.editor.getModel();
      if (!model) return;
      const totalLines = model.getLineCount();

      let citeLine = 41;
      let synctexLine = 44;
      let eqLine = 55;

      for (let i = 1; i <= totalLines; i++) {
        const lineContent = model.getLineContent(i);
        if (lineContent.includes('Kitaev2003unmatched') || lineContent.includes('Under biased Pauli')) {
          citeLine = i;
        }
        if (lineContent.includes('Aliferis2006quantum') || lineContent.includes('modified stabilizer formalism')) {
          synctexLine = i;
        }
        if (lineContent.includes('\\mathcal{H} =') || lineContent.includes('hamiltonian')) {
          eqLine = i;
        }
      }

      this.overleafDecorations = this.editor.deltaDecorations(this.overleafDecorations || [], [
        // 1. Line 41 Error Marker
        {
          range: new this.monaco.Range(citeLine, 1, citeLine, 1),
          options: {
            isWholeLine: false,
            glyphMarginClassName: 'ol-glyph-error-dot',
            linesDecorationsClassName: 'ol-line-number-error'
          }
        },
        // 2. Line 44 SyncTeX Bidirectional Jump Indicator
        {
          range: new this.monaco.Range(synctexLine, 1, synctexLine, 1),
          options: {
            isWholeLine: true,
            className: 'ol-synctex-line-row',
            glyphMarginClassName: 'ol-glyph-synctex-arrows',
            linesDecorationsClassName: 'ol-line-number-synctex'
          }
        },
        // 3. Collaborator Selection (Dr. Elena V.) over equation
        {
          range: new this.monaco.Range(eqLine, 1, eqLine, 80),
          options: {
            className: 'collab-selection-highlight'
          }
        }
      ]);

      // Add or update inline view zone for Line citation error callout card
      this.editor.changeViewZones((changeAccessor) => {
        if (this.errorZoneId) {
          changeAccessor.removeZone(this.errorZoneId);
          this.errorZoneId = null;
        }

        const domNode = document.createElement('div');
        domNode.className = 'inline-warning-callout';
        domNode.innerHTML = `
          <div class="inline-warn-badge">⚠</div>
          <div style="flex:1; overflow:hidden; text-overflow:ellipsis;"><strong>Line ${citeLine}:</strong> Unresolved citation key <code>Kitaev2003unmatched</code></div>
          <button class="ol-btn-jump" id="jumpToBibFromCallout" style="background:#fff; border:1px solid #ffa39e; color:#cf1322; font-weight:600; padding:2px 8px; border-radius:3px; cursor:pointer; font-size:11px; white-space:nowrap;">Resolve in .bib</button>
          <button id="dismissCalloutBtn" style="background:transparent; border:none; color:#cf1322; cursor:pointer; font-size:13px; margin-left:6px; line-height:1;" title="Dismiss callout">✕</button>
        `;
        domNode.querySelector('#jumpToBibFromCallout')?.addEventListener('click', () => {
          window.dispatchEvent(new CustomEvent('latexleaf-resolve-bib'));
        });
        domNode.querySelector('#dismissCalloutBtn')?.addEventListener('click', () => {
          this.editor.changeViewZones((ca) => {
            if (this.errorZoneId) {
              ca.removeZone(this.errorZoneId);
              this.errorZoneId = null;
            }
          });
        });

        // Exact height in px with placement directly at citeLine to prevent line collisions
        this.errorZoneId = changeAccessor.addZone({
          afterLineNumber: citeLine,
          heightInPx: 38,
          domNode: domNode
        });
      });

      // Add or update live collaborator widget (Dr. Elena V.)
      if (!this.collabWidget) {
        const container = document.createElement('div');
        container.className = 'collab-presence-container';
        container.innerHTML = `
          <div class="collab-presence-pill">
            <span style="color:#b7ebc6; font-size:9px;">●</span> Dr. Elena V.
          </div>
          <div class="collab-presence-cursor"></div>
        `;
        this.collabWidget = {
          getId: () => 'collab.elena.v',
          getDomNode: () => container,
          getPosition: () => ({
            position: { lineNumber: eqLine, column: 1 },
            preference: [this.monaco.editor.ContentWidgetPositionPreference.EXACT]
          })
        };
        this.editor.addContentWidget(this.collabWidget);
      } else {
        this.editor.layoutContentWidget(this.collabWidget);
      }
    } else {
      if (this.overleafDecorations) {
        this.overleafDecorations = this.editor.deltaDecorations(this.overleafDecorations, []);
      }
      if (this.errorZoneId) {
        this.editor.changeViewZones((changeAccessor) => {
          changeAccessor.removeZone(this.errorZoneId);
          this.errorZoneId = null;
        });
      }
      if (this.collabWidget) {
        this.editor.removeContentWidget(this.collabWidget);
        this.collabWidget = null;
      }
    }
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
    const model = this.editor.getModel();
    if (!model) return;

    const markers = [];

    for (const err of errors) {
      if (err.file === this.currentPath || err.file.endsWith(this.currentPath)) {
        markers.push({
          severity: this.monaco.MarkerSeverity.Error,
          startLineNumber: err.line,
          startColumn: 1,
          endLineNumber: err.line,
          endColumn: 100,
          message: err.message
        });
      }
    }

    for (const warn of warnings) {
      if (warn.file === this.currentPath || warn.file.endsWith(this.currentPath)) {
        markers.push({
          severity: this.monaco.MarkerSeverity.Warning,
          startLineNumber: warn.line,
          startColumn: 1,
          endLineNumber: warn.line,
          endColumn: 100,
          message: warn.message
        });
      }
    }

    this.monaco.editor.setModelMarkers(model, 'latex', markers);
  }

  getSelection() {
    if (!this.editor) return '';
    const selection = this.editor.getSelection();
    return this.editor.getModel().getValueInRange(selection);
  }

  replaceSelection(newText) {
    if (!this.editor) return;
    const selection = this.editor.getSelection();
    this.editor.executeEdits('ai-replace', [
      { range: selection, text: newText, forceMoveMarkers: true }
    ]);
  }

  wrapSelection(prefix, suffix) {
    if (!this.editor) return;
    const selection = this.editor.getSelection();
    const model = this.editor.getModel();
    const selectedText = model.getValueInRange(selection);
    const replacement = `${prefix}${selectedText || ''}${suffix}`;

    this.editor.executeEdits('quick-wrap', [
      { range: selection, text: replacement, forceMoveMarkers: true }
    ]);

    // Position cursor inside if nothing was selected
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
    if (!this.editor) return;
    const snippetContribution = this.editor.getContribution('snippetController2');
    if (snippetContribution) {
      snippetContribution.insert(snippetText);
    } else {
      this.replaceSelection(snippetText);
    }
    this.editor.focus();
  }

  formatCode() {
    if (!this.editor) return;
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

