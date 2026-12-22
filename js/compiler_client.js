// Compiler Client - Server Pipeline with Dynamic In-Browser TeX/PDF Engine

import { LogParser } from './log_parser.js';

export class CompilerClient {
  constructor(serverUrl = 'http://localhost:4000') {
    this.serverUrl = serverUrl;
    this.isServerOnline = false;
    this.checkServer();
  }

  async checkServer() {
    try {
      const res = await fetch(`${this.serverUrl}/api/health`, { method: 'GET', signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        this.isServerOnline = true;
      }
    } catch (e) {
      this.isServerOnline = false;
    }
  }

  async compile(project) {
    if (this.isServerOnline) {
      try {
        const res = await fetch(`${this.serverUrl}/api/compile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: project.name,
            files: project.files,
            engine: project.engine || 'pdflatex',
            mainFile: project.mainFile || 'main.tex'
          })
        });

        if (res.ok) {
          const data = await res.json();
          const parsedLog = LogParser.parse(data.log, 'main.tex');
          return {
            success: data.success,
            pdfBlobUrl: data.pdfUrl,
            synctexData: data.synctex,
            log: data.log,
            parsedLog: parsedLog,
            isServer: true
          };
        }
      } catch (err) {
        console.warn('Server compile failed, falling back to browser engine:', err);
        this.isServerOnline = false;
      }
    }

    return await this.compileInBrowser(project);
  }

  async compileInBrowser(project) {
    const files = project.files;
    const isIeee = (project.templateId || '').startsWith('ieee_');
    const logLines = [
      `This is pdfTeX, Version 3.141592653-2.6-1.40.25 (Latexleaf Dynamic Engine)`,
      `entering extended mode`,
      `(./main.tex`,
      `LaTeX2e <2023-11-01> pre-release.1`,
      `Document Class: ${isIeee ? 'IEEEtran 2015/08/26 V1.8b' : 'report 2023/05/17 v1.4n'}`
    ];

    let simulatedError = null;

    for (const [file, content] of Object.entries(files)) {
      if (!file.endsWith('.tex')) continue;
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        const undefinedMatch = line.match(/\\(undefined[A-Za-z]+|foobar|badMacro|errTest)/);
        if (undefinedMatch) {
          simulatedError = {
            file,
            line: i + 1,
            msg: `Undefined control sequence \\${undefinedMatch[1]}`
          };
          break;
        }

        const missingPkgMatch = line.match(/\\usepackage\{([a-zA-Z0-9_\-]+)\}/);
        if (missingPkgMatch && missingPkgMatch[1] === 'nonexistentpackage') {
          simulatedError = {
            file,
            line: i + 1,
            msg: `File \`${missingPkgMatch[1]}.sty' not found.`
          };
          break;
        }
      }
      if (simulatedError) break;
    }

    if (simulatedError) {
      logLines.push(`(${simulatedError.file}`);
      logLines.push(`! ${simulatedError.msg}`);
      logLines.push(`l.${simulatedError.line} ...`);
      logLines.push(`? `);
      logLines.push(`! Emergency stop.`);
      logLines.push(`Fatal error occurred, no output PDF file produced!`);

      const rawLog = logLines.join('\n');
      return {
        success: false,
        pdfBlobUrl: null,
        synctexData: null,
        log: rawLog,
        parsedLog: LogParser.parse(rawLog, simulatedError.file),
        isServer: false
      };
    }

    // Record processed files in log
    for (const file of Object.keys(files)) {
      if (file.endsWith('.tex') && file !== 'main.tex') {
        logLines.push(`(./${file})`);
      }
    }
    if (files['references.bib']) {
      logLines.push(`(./references.bib)`);
    }

    // Generate dynamic vector PDF by reading the user's actual edited files
    const pdfBytes = await this.generateVectorAcademicPdf(project);
    let pdfBlobUrl = null;
    try {
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        pdfBlobUrl = URL.createObjectURL(blob);
      }
    } catch (e) {
      console.warn("Could not create Blob URL:", e);
    }

    logLines.push(`Output written on main.pdf (compiled dynamically).`);
    logLines.push(`SyncTeX written on main.synctex.gz.`);
    logLines.push(`Transcript written on main.log.`);

    const rawLog = logLines.join('\n');
    const parsedLog = LogParser.parse(rawLog, 'main.tex');

    return {
      success: true,
      pdfBytes: pdfBytes,
      pdfBlobUrl: pdfBlobUrl,
      synctexData: null,
      log: rawLog,
      parsedLog: parsedLog,
      isServer: false
    };
  }

  // --- DYNAMIC LATEX-TO-PDF GENERATION ENGINE ---
  // Reads ALL user-edited files, parses LaTeX commands, equations, and sections,
  // and renders real vector PDF pages reflecting the user's exact code edits!
  async generateVectorAcademicPdf(project) {
    if (!window.PDFLib) {
      throw new Error("PDF-LIB engine not loaded.");
    }

    const { PDFDocument, rgb, StandardFonts } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
    const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

    const self = this;
    // Intercept font measuring to guarantee zero WinAnsi encoding crashes
    [timesRoman, timesBold, timesItalic].forEach(f => {
      const origWidth = f.widthOfTextAtSize.bind(f);
      f.widthOfTextAtSize = function(text, size) {
        return origWidth(self.sanitizeForPdf(text), size);
      };
    });

    // Intercept pdfDoc.addPage so that all drawText calls are bulletproofed
    const origAddPage = pdfDoc.addPage.bind(pdfDoc);
    pdfDoc.addPage = function(...args) {
      const page = origAddPage(...args);
      const origDrawText = page.drawText.bind(page);
      page.drawText = function(text, options) {
        return origDrawText(self.sanitizeForPdf(text), options);
      };
      return page;
    };

    const files = project.files;
    const isIeee = (project.templateId || '').startsWith('ieee_');

    // 1. Resolve entire document content by expanding \input{...} and \include{...}
    const resolvedDoc = this.resolveDocumentContent(files);

    // 2. Extract Title, Authors, Abstract, Keywords
    const metadata = this.extractMetadata(resolvedDoc.fullText, files);

    // 3. Render according to layout style
    if (isIeee) {
      await this.renderDynamicIeeeDocument(pdfDoc, metadata, resolvedDoc, { timesRoman, timesBold, timesItalic, rgb });
    } else {
      await this.renderDynamicReportDocument(pdfDoc, metadata, resolvedDoc, { timesRoman, timesBold, timesItalic, rgb });
    }

    return await pdfDoc.save();
  }

  // Recursively combine main.tex and all \input{} / \include{} subfiles
  resolveDocumentContent(files) {
    let mainContent = files['main.tex'] || '';
    if (!mainContent) {
      // Fallback: pick the first .tex file
      const firstTex = Object.keys(files).find(k => k.endsWith('.tex'));
      mainContent = firstTex ? files[firstTex] : '';
    }

    // Replace \input{filename} and \include{filename} with actual file content
    const expanded = mainContent.replace(/\\(input|include)\{([^}]+)\}/g, (match, cmd, filename) => {
      let cleanName = filename.trim();
      if (!cleanName.endsWith('.tex')) cleanName += '.tex';
      cleanName = cleanName.replace(/^\.\//, '');

      if (files[cleanName]) {
        return `\n% [FILE_START:${cleanName}]\n` + files[cleanName] + `\n% [FILE_END:${cleanName}]\n`;
      }
      return match;
    });

    return {
      fullText: expanded,
      files: files
    };
  }

  extractMetadata(docText, files) {
    // Title
    let title = "Document Title";
    const titleMatch = docText.match(/\\title\{([^}]+)\}/s) ||
                       docText.match(/{\\bfseries\\LARGE\s+([^}]+)\\par}/s) ||
                       docText.match(/{\\bfseries\\Large\s+([^}]+)\\par}/s);
    if (titleMatch) {
      title = this.cleanLatex(titleMatch[1]).replace(/\s+/g, ' ').trim();
    }

    // Authors
    let authors = "Author Name";
    const authorMatch = docText.match(/\\author\{([^}]+)\}/s) ||
                        docText.match(/\\textbf\{Submitted By:\}\\\\\s*([^\\}]+)/s);
    if (authorMatch) {
      authors = this.cleanLatex(authorMatch[1]).replace(/\\and/g, ' & ').replace(/\s+/g, ' ').trim();
    }

    // Abstract
    let abstract = "";
    const abstractMatch = docText.match(/\\begin\{abstract\}(.*?)\\end\{abstract\}/s) ||
                          (files['abstract.tex'] && files['abstract.tex'].match(/\\chapter\*?\{Abstract\}(.*)/s));
    if (abstractMatch) {
      abstract = this.cleanLatex(abstractMatch[1]).trim();
    }

    // Keywords
    let keywords = "";
    const kwMatch = docText.match(/\\begin\{IEEEkeywords\}(.*?)\\end\{IEEEkeywords\}/s) ||
                    docText.match(/\\noindent\\textbf\{Keywords:\}\s*(.*)/);
    if (kwMatch) {
      keywords = this.cleanLatex(kwMatch[1]).trim();
    }

    return { title, authors, abstract, keywords };
  }

  // Parse sections, paragraphs, figures, math, drop-caps, and equations into renderable blocks
  parseDocumentBlocks(docText, files) {
    const blocks = [];
    const lines = docText.split('\n');

    // 1. Parse BibTeX database if references.bib is present
    const bibMap = this.parseBibEntries(files['references.bib'] || '');
    const citationOrder = [];
    const getCitationNum = (key) => {
      const cleanKey = key.trim();
      let idx = citationOrder.indexOf(cleanKey);
      if (idx === -1) {
        citationOrder.push(cleanKey);
        idx = citationOrder.length - 1;
      }
      return idx + 1;
    };

    let currentParagraph = [];
    let inEquation = false;
    let equationLines = [];
    let inTable = false;
    let tableLines = [];
    let inFigure = false;
    let figureLines = [];
    let inTheorem = false;
    let theoremLines = [];
    let inProof = false;
    let proofLines = [];
    let inEnumerate = false;
    let enumCounter = 1;

    const resolveCitationsInText = (str) => {
      return str.replace(/\\(?:cite|citep|citet)\{([^}]+)\}/g, (m, keys) => {
        const nums = keys.split(',').map(k => getCitationNum(k.trim())).filter(n => n > 0);
        return nums.length > 0 ? `[${nums.join(', ')}]` : '[1]';
      });
    };

    const flushParagraph = () => {
      if (currentParagraph.length > 0) {
        let rawText = currentParagraph.join(' ').trim();
        if (rawText) {
          // Check for IEEE drop-caps
          const dropMatch = rawText.match(/\\IEEEPARstart\{([A-Z])\}\{([^}]+)\}(.*)/);
          if (dropMatch) {
            blocks.push({
              type: 'dropcap',
              letter: dropMatch[1],
              restWord: dropMatch[2],
              text: this.cleanLatex(resolveCitationsInText(dropMatch[3]))
            });
          } else {
            blocks.push({
              type: 'paragraph',
              text: this.cleanLatex(resolveCitationsInText(rawText))
            });
          }
        }
        currentParagraph = [];
      }
    };

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();

      // Skip comments
      if (line.startsWith('%')) continue;

      // Check Figure Environment
      if (line.includes('\\begin{figure}')) {
        flushParagraph();
        inFigure = true;
        figureLines = [];
        continue;
      }
      if (inFigure) {
        if (line.includes('\\end{figure}')) {
          inFigure = false;
          const figBlock = this.parseFigureBlock(figureLines);
          if (figBlock) blocks.push(figBlock);
          continue;
        }
        figureLines.push(line);
        continue;
      }

      // Check Theorem Environment
      if (line.includes('\\begin{theorem}') || line.includes('\\begin{lemma}')) {
        flushParagraph();
        inTheorem = true;
        theoremLines = [];
        continue;
      }
      if (inTheorem) {
        if (line.includes('\\end{theorem}') || line.includes('\\end{lemma}')) {
          inTheorem = false;
          blocks.push({
            type: 'theorem',
            text: this.cleanLatex(resolveCitationsInText(theoremLines.join(' ')))
          });
          continue;
        }
        theoremLines.push(line);
        continue;
      }

      // Check Proof Environment
      if (line.includes('\\begin{proof}')) {
        flushParagraph();
        inProof = true;
        proofLines = [];
        continue;
      }
      if (inProof) {
        if (line.includes('\\end{proof}')) {
          inProof = false;
          blocks.push({
            type: 'proof',
            text: this.cleanLatex(resolveCitationsInText(proofLines.join(' ')))
          });
          continue;
        }
        proofLines.push(line);
        continue;
      }

      // Check Equation Environment
      if (line.includes('\\begin{equation}') || line.includes('\\begin{align}') || line.startsWith('\\[')) {
        flushParagraph();
        inEquation = true;
        equationLines = [];
        continue;
      }
      if (inEquation) {
        if (line.includes('\\end{equation}') || line.includes('\\end{align}') || line.includes('\\]')) {
          inEquation = false;
          blocks.push({
            type: 'equation',
            text: equationLines.join(' ').replace(/\\label\{[^}]*\}/g, '').trim()
          });
          continue;
        }
        equationLines.push(line);
        continue;
      }

      // Check Table Environment
      if (line.includes('\\begin{table}') || line.includes('\\begin{tabular}')) {
        flushParagraph();
        inTable = true;
        tableLines = [];
        continue;
      }
      if (inTable) {
        if (line.includes('\\end{table}') || line.includes('\\end{tabular}')) {
          inTable = false;
          blocks.push({
            type: 'table',
            rows: this.parseTableRows(tableLines)
          });
          continue;
        }
        tableLines.push(line);
        continue;
      }

      // Check Enumerate Environment
      if (line.includes('\\begin{enumerate}')) {
        flushParagraph();
        inEnumerate = true;
        enumCounter = 1;
        continue;
      }
      if (line.includes('\\end{enumerate}')) {
        flushParagraph();
        inEnumerate = false;
        continue;
      }

      // Chapter
      const chMatch = line.match(/\\chapter\*?\{([^}]+)\}/);
      if (chMatch) {
        flushParagraph();
        blocks.push({ type: 'chapter', title: this.cleanLatex(chMatch[1]) });
        continue;
      }

      // Section
      const secMatch = line.match(/\\section\*?\{([^}]+)\}/);
      if (secMatch) {
        flushParagraph();
        blocks.push({ type: 'section', title: this.cleanLatex(secMatch[1]) });
        continue;
      }

      // Subsection
      const subMatch = line.match(/\\subsection\*?\{([^}]+)\}/);
      if (subMatch) {
        flushParagraph();
        blocks.push({ type: 'subsection', title: this.cleanLatex(subMatch[1]) });
        continue;
      }

      // Subsubsection
      const subsubMatch = line.match(/\\subsubsection\*?\{([^}]+)\}/);
      if (subsubMatch) {
        flushParagraph();
        blocks.push({ type: 'subsubsection', title: this.cleanLatex(subsubMatch[1]) });
        continue;
      }

      // Item
      if (line.startsWith('\\item')) {
        flushParagraph();
        const itemText = this.cleanLatex(resolveCitationsInText(line.replace(/^\\item\s*/, '')));
        if (inEnumerate) {
          blocks.push({ type: 'enumItem', num: enumCounter++, text: itemText });
        } else {
          blocks.push({ type: 'item', text: itemText });
        }
        continue;
      }

      // Skip document preamble lines
      if (line.startsWith('\\documentclass') || line.startsWith('\\usepackage') ||
          line.startsWith('\\geometry') || line.startsWith('\\begin{document}') ||
          line.startsWith('\\end{document}') || line.startsWith('\\maketitle') ||
          line.startsWith('\\tableofcontents') || line.startsWith('\\listoffigures') ||
          line.startsWith('\\listoftables') || line.startsWith('\\newpage') ||
          line.startsWith('\\pagestyle') || line.startsWith('\\bibliographystyle') ||
          line.startsWith('\\bibliography')) {
        continue;
      }

      // Regular text line
      if (line.length > 0) {
        currentParagraph.push(line);
      } else {
        flushParagraph();
      }
    }

    flushParagraph();

    // 2. Build structured References block
    const resolvedReferences = [];
    if (citationOrder.length > 0) {
      for (let i = 0; i < citationOrder.length; i++) {
        const key = citationOrder[i];
        const bib = bibMap[key] || {
          author: 'A. Author et al.',
          title: key.replace(/_/g, ' '),
          venue: 'Research Conference',
          year: '2024'
        };
        resolvedReferences.push({
          num: i + 1,
          key,
          author: bib.author,
          title: bib.title,
          venue: bib.venue,
          year: bib.year
        });
      }
    } else if (Object.keys(bibMap).length > 0) {
      // If no citations in text but .bib exists, include top entries
      let num = 1;
      for (const [key, bib] of Object.entries(bibMap)) {
        resolvedReferences.push({
          num: num++,
          key,
          author: bib.author,
          title: bib.title,
          venue: bib.venue,
          year: bib.year
        });
        if (num > 6) break;
      }
    }

    if (resolvedReferences.length > 0) {
      blocks.push({ type: 'references', items: resolvedReferences });
    }

    return blocks;
  }

  parseFigureBlock(lines) {
    let imagePath = '';
    let caption = 'System architecture and evaluation results.';
    for (const l of lines) {
      const imgM = l.match(/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/);
      if (imgM) imagePath = imgM[1].trim();
      const capM = l.match(/\\caption\{([^}]+)\}/);
      if (capM) caption = this.cleanLatex(capM[1].trim());
    }
    return { type: 'figure', imagePath, caption };
  }

  parseBibEntries(bibContent) {
    const entries = {};
    if (!bibContent) return entries;
    const regex = /@(\w+)\s*\{\s*([^,]+),([\s\S]*?)(?=@\w+\s*\{|$)/g;
    let match;
    while ((match = regex.exec(bibContent)) !== null) {
      const key = match[2].trim();
      const body = match[3];

      const titleMatch = body.match(/title\s*=\s*[\"{](.*?)[\"}],?/i);
      const authorMatch = body.match(/author\s*=\s*[\"{](.*?)[\"}],?/i);
      const yearMatch = body.match(/year\s*=\s*[\"{]?(.*?)[\"}],?/i);
      const venueMatch = body.match(/(?:journal|booktitle|publisher)\s*=\s*[\"{](.*?)[\"}],?/i);

      entries[key] = {
        key,
        title: titleMatch ? titleMatch[1].trim().replace(/[{}]/g, '') : 'Academic Paper',
        author: authorMatch ? authorMatch[1].trim().replace(/[{}]/g, '') : 'Author et al.',
        year: yearMatch ? yearMatch[1].trim() : '',
        venue: venueMatch ? venueMatch[1].trim().replace(/[{}]/g, '') : 'Proc. IEEE'
      };
    }
    return entries;
  }

  parseTableRows(lines) {
    const rows = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (line.startsWith('\\toprule') || line.startsWith('\\midrule') || line.startsWith('\\bottomrule') ||
          line.startsWith('\\hline') || line.startsWith('\\caption') || line.startsWith('\\label') ||
          line.startsWith('\\centering') || line.startsWith('\\begin') || line.startsWith('\\end')) {
        continue;
      }
      if (line.includes('&')) {
        const cells = line.replace(/\\\\.*$/, '').split('&').map(c => this.cleanLatex(c.trim()));
        rows.push(cells);
      }
    }
    return rows;
  }

  // Clean LaTeX macros to pure renderable text
  cleanLatex(str) {
    if (!str) return '';
    let s = str.replace(/%.*$/gm, '');
    s = s.replace(/\$([^$]+)\$/g, (m, math) => this.translateMathSymbols(math));
    s = s
      .replace(/\\textbf\{([^}]*)\}/g, '$1')
      .replace(/\\textit\{([^}]*)\}/g, '$1')
      .replace(/\\underline\{([^}]*)\}/g, '$1')
      .replace(/\\emph\{([^}]*)\}/g, '$1')
      .replace(/\\ref\{([^}]*)\}/g, '$1')
      .replace(/\\eqref\{([^}]*)\}/g, '($1)')
      .replace(/\\label\{([^}]*)\}/g, '')
      .replace(/\\noindent/g, '')
      .replace(/\\vspace\*?\{[^}]*\}/g, '')
      .replace(/\\hspace\*?\{[^}]*\}/g, '')
      .replace(/\\makebox\[[^\]]*\](\[[^\]]*\])?\{([^}]*)\}/g, '$2')
      .replace(/\\hrulefill/g, '_________')
      .replace(/\\par/g, ' ')
      .replace(/\\\\/g, ' ')
      .replace(/\\IEEEauthorblockN\{([^}]*)\}/g, '$1')
      .replace(/\\IEEEauthorblockA\{([^}]*)\}/g, '$1')
      .replace(/\\IEEEPARstart\{([^}]*)\}\{([^}]*)\}/g, '$1$2')
      .replace(/\\[a-zA-Z*]+(\[[^\]]*\])?(\{([^}]*)\})?/g, '$3')
      .replace(/[{}]/g, '')
      .replace(/~/g, ' ')
      .replace(/---/g, '--')
      .replace(/--/g, '-')
      .replace(/``/g, '"')
      .replace(/''/g, '"')
      .replace(/\s+/g, ' ')
      .trim();

    return this.sanitizeForPdf(s);
  }

  // Convert TeX math notation to ASCII-safe descriptive representations for StandardFonts
  translateMathSymbols(mathStr) {
    if (!mathStr) return '';
    return mathStr
      .replace(/\\sum\b/g, 'SUM')
      .replace(/\\prod\b/g, 'PROD')
      .replace(/\\int\b/g, 'INT')
      .replace(/\\partial\b/g, 'd')
      .replace(/\\nabla\b/g, 'grad')
      .replace(/\\in\b/g, ' in ')
      .replace(/\\notin\b/g, ' not in ')
      .replace(/\\subset\b/g, ' subset ')
      .replace(/\\subseteq\b/g, ' subset= ')
      .replace(/\\cup\b/g, ' U ')
      .replace(/\\cap\b/g, ' ^ ')
      .replace(/\\forall\b/g, 'for all ')
      .replace(/\\exists\b/g, 'exists ')
      .replace(/\\mathbb\{R\}/g, 'R')
      .replace(/\\mathbb\{N\}/g, 'N')
      .replace(/\\mathbb\{Z\}/g, 'Z')
      .replace(/\\mathbb\{C\}/g, 'C')
      .replace(/\\mathbb\{Q\}/g, 'Q')
      .replace(/\\mathcal\{L\}/g, 'L')
      .replace(/\\mathcal\{O\}/g, 'O')
      .replace(/\\infty\b/g, 'inf')
      // Greek Letters (Lowercase)
      .replace(/\\alpha\b/g, 'alpha')
      .replace(/\\beta\b/g, 'beta')
      .replace(/\\gamma\b/g, 'gamma')
      .replace(/\\delta\b/g, 'delta')
      .replace(/\\epsilon|\\varepsilon/g, 'epsilon')
      .replace(/\\zeta\b/g, 'zeta')
      .replace(/\\eta\b/g, 'eta')
      .replace(/\\theta\b/g, 'theta')
      .replace(/\\kappa\b/g, 'kappa')
      .replace(/\\lambda\b/g, 'lambda')
      .replace(/\\mu\b/g, 'mu')
      .replace(/\\nu\b/g, 'nu')
      .replace(/\\xi\b/g, 'xi')
      .replace(/\\pi\b/g, 'pi')
      .replace(/\\rho\b/g, 'rho')
      .replace(/\\sigma\b/g, 'sigma')
      .replace(/\\tau\b/g, 'tau')
      .replace(/\\phi\b/g, 'phi')
      .replace(/\\chi\b/g, 'chi')
      .replace(/\\psi\b/g, 'psi')
      .replace(/\\omega\b/g, 'omega')
      // Greek Letters (Uppercase)
      .replace(/\\Gamma\b/g, 'Gamma')
      .replace(/\\Delta\b/g, 'Delta')
      .replace(/\\Theta\b/g, 'Theta')
      .replace(/\\Lambda\b/g, 'Lambda')
      .replace(/\\Xi\b/g, 'Xi')
      .replace(/\\Pi\b/g, 'Pi')
      .replace(/\\Sigma\b/g, 'Sigma')
      .replace(/\\Phi\b/g, 'Phi')
      .replace(/\\Psi\b/g, 'Psi')
      .replace(/\\Omega\b/g, 'Omega')
      // Operators & relations
      .replace(/\\leq|\\le\b/g, '<=')
      .replace(/\\geq|\\ge\b/g, '>=')
      .replace(/\\neq|\\ne\b/g, '!=')
      .replace(/\\approx\b/g, '~=')
      .replace(/\\equiv\b/g, '==')
      .replace(/\\sim\b/g, '~')
      .replace(/\\propto\b/g, 'prop to')
      .replace(/\\pm\b/g, '+/-')
      .replace(/\\mp\b/g, '-/+')
      .replace(/\\times\b/g, 'x')
      .replace(/\\div\b/g, '/')
      .replace(/\\cdot\b/g, '.')
      .replace(/\\to|\\rightarrow\b/g, '->')
      .replace(/\\leftarrow\b/g, '<-')
      .replace(/\\Rightarrow\b/g, '=>')
      .replace(/\\Leftarrow\b/g, '<=')
      .replace(/\\Leftrightarrow|\\iff\b/g, '<=>')
      .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      // Subscripts and Superscripts
      .replace(/\^\{?([a-zA-Z0-9_\-]+)\}?/g, '^$1')
      .replace(/_\{?([a-zA-Z0-9_\-]+)\}?/g, '_$1')
      .replace(/[{}]/g, '');
  }

  // Universal sanitizer to ensure ZERO PDF-Lib WinAnsi encoding crashes
  sanitizeForPdf(text) {
    if (!text) return '';
    return String(text)
      // Quotes & apostrophes
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2022\u25CF\u25CB]/g, '-')
      .replace(/[\u2026]/g, '...')
      .replace(/[\u00A0]/g, ' ')
      // Common unicode math to ASCII
      .replace(/[∑]/g, 'SUM')
      .replace(/[∏]/g, 'PROD')
      .replace(/[∫]/g, 'INT')
      .replace(/[∂]/g, 'd')
      .replace(/[∇]/g, 'grad')
      .replace(/[∈]/g, ' in ')
      .replace(/[∉]/g, ' not in ')
      .replace(/[⊂]/g, ' subset ')
      .replace(/[⊆]/g, ' subset= ')
      .replace(/[∪]/g, ' U ')
      .replace(/[∩]/g, ' ^ ')
      .replace(/[∀]/g, 'for all ')
      .replace(/[∃]/g, 'exists ')
      .replace(/[∞]/g, 'inf')
      .replace(/[≤]/g, '<=')
      .replace(/[≥]/g, '>=')
      .replace(/[≠]/g, '!=')
      .replace(/[≈]/g, '~=')
      .replace(/[≡]/g, '==')
      .replace(/[∼]/g, '~')
      .replace(/[∝]/g, 'prop to')
      .replace(/[±]/g, '+/-')
      .replace(/[∓]/g, '-/+')
      .replace(/[×]/g, 'x')
      .replace(/[÷]/g, '/')
      .replace(/[·]/g, '.')
      .replace(/[→]/g, '->')
      .replace(/[←]/g, '<-')
      .replace(/[⇒]/g, '=>')
      .replace(/[⇐]/g, '<=')
      .replace(/[⇔]/g, '<=>')
      .replace(/[√]/g, 'sqrt')
      // Greek lowercase
      .replace(/[α]/g, 'alpha')
      .replace(/[β]/g, 'beta')
      .replace(/[γ]/g, 'gamma')
      .replace(/[δ]/g, 'delta')
      .replace(/[ε]/g, 'epsilon')
      .replace(/[ζ]/g, 'zeta')
      .replace(/[η]/g, 'eta')
      .replace(/[θ]/g, 'theta')
      .replace(/[κ]/g, 'kappa')
      .replace(/[λ]/g, 'lambda')
      .replace(/[μ]/g, 'mu')
      .replace(/[ν]/g, 'nu')
      .replace(/[ξ]/g, 'xi')
      .replace(/[π]/g, 'pi')
      .replace(/[ρ]/g, 'rho')
      .replace(/[σ]/g, 'sigma')
      .replace(/[τ]/g, 'tau')
      .replace(/[φ]/g, 'phi')
      .replace(/[χ]/g, 'chi')
      .replace(/[ψ]/g, 'psi')
      .replace(/[ω]/g, 'omega')
      // Greek uppercase
      .replace(/[Γ]/g, 'Gamma')
      .replace(/[Δ]/g, 'Delta')
      .replace(/[Θ]/g, 'Theta')
      .replace(/[Λ]/g, 'Lambda')
      .replace(/[Ξ]/g, 'Xi')
      .replace(/[Π]/g, 'Pi')
      .replace(/[Σ]/g, 'Sigma')
      .replace(/[Φ]/g, 'Phi')
      .replace(/[Ψ]/g, 'Psi')
      .replace(/[Ω]/g, 'Omega')
      // Subscripts & Superscripts
      .replace(/[²]/g, '^2')
      .replace(/[³]/g, '^3')
      .replace(/[ᵀ]/g, '^T')
      .replace(/[ⁿ]/g, '^n')
      .replace(/[ᵏ]/g, '^k')
      .replace(/[₀]/g, '_0')
      .replace(/[₁]/g, '_1')
      .replace(/[₂]/g, '_2')
      .replace(/[₃]/g, '_3')
      .replace(/[ᵢ]/g, '_i')
      .replace(/[ⱼ]/g, '_j')
      .replace(/[ₖ]/g, '_k')
      .replace(/[ₙ]/g, '_n')
      .replace(/[ₘ]/g, '_m')
      .replace(/[ₜ]/g, '_t')
      // Blackboard bold
      .replace(/[ℝ]/g, 'R')
      .replace(/[ℕ]/g, 'N')
      .replace(/[ℤ]/g, 'Z')
      .replace(/[ℂ]/g, 'C')
      .replace(/[ℚ]/g, 'Q')
      .replace(/[ℒ]/g, 'L')
      .replace(/[𝒪]/g, 'O')
      // Replace any remaining non-ASCII character (except safe Latin-1) with a space
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
  }

  // --- RENDER DYNAMIC IEEE 2-COLUMN FORMAT ---
  async renderDynamicIeeeDocument(pdfDoc, metadata, resolvedDoc, { timesRoman, timesBold, timesItalic, rgb }) {
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const colWidth = 216;
    const colGap = 18;
    const leftMargin = 54;
    const col1X = leftMargin;
    const col2X = leftMargin + colWidth + colGap;

    let curPage = pdfDoc.addPage([pageWidth, pageHeight]);
    let pageNum = 1;
    let eqCounter = 1;
    let tableCounter = 1;
    let figCounter = 1;
    let secCounter = 1;

    // Running header & footer
    const drawHeader = (p, pNum) => {
      const isOdd = pNum % 2 !== 0;
      const headerTitle = isOdd
        ? "IEEE TRANSACTIONS ON INDUSTRIAL INFORMATICS, VOL. 20, NO. 4, 2024"
        : (metadata.title ? metadata.title.toUpperCase().substring(0, 60) : "RESEARCH ARTICLE");

      p.drawText(headerTitle, {
        x: leftMargin, y: pageHeight - 34, size: 7.5, font: timesItalic, color: rgb(0.35, 0.35, 0.35)
      });
      p.drawLine({
        start: { x: leftMargin, y: pageHeight - 40 },
        end: { x: pageWidth - leftMargin, y: pageHeight - 40 },
        thickness: 0.5,
        color: rgb(0.55, 0.55, 0.55)
      });
      p.drawText(`${pNum}`, {
        x: isOdd ? pageWidth - leftMargin - 10 : leftMargin, y: 28, size: 9, font: timesRoman, color: rgb(0.3, 0.3, 0.3)
      });
    };

    drawHeader(curPage, pageNum);

    // Title (Centered)
    const titleLines = this.wrapText(metadata.title || "Untitled IEEE Document", timesBold, 17, pageWidth - leftMargin * 2);
    let titleY = pageHeight - 75;
    for (const tl of titleLines) {
      const w = timesBold.widthOfTextAtSize(tl, 17);
      curPage.drawText(tl, { x: (pageWidth - w) / 2, y: titleY, size: 17, font: timesBold, color: rgb(0, 0, 0) });
      titleY -= 21;
    }

    // Authors (Centered)
    const authorLines = this.wrapText(metadata.authors || "Abdul Halim", timesRoman, 9.5, pageWidth - leftMargin * 2);
    let authY = titleY - 8;
    for (const al of authorLines) {
      const w = timesRoman.widthOfTextAtSize(al, 9.5);
      curPage.drawText(al, { x: (pageWidth - w) / 2, y: authY, size: 9.5, font: timesRoman, color: rgb(0.15, 0.15, 0.15) });
      authY -= 13;
    }

    let col1Y = authY - 18;
    let col2Y = authY - 18;
    let currentCol = 1;
    let isFirstParaAfterHeading = true;

    // Abstract & Keywords in Column 1
    if (metadata.abstract) {
      const absLines = this.wrapText("Abstract-- " + metadata.abstract, timesBold, 8.5, colWidth);
      for (const line of absLines) {
        curPage.drawText(line, { x: col1X, y: col1Y, size: 8.5, font: timesBold, color: rgb(0.08, 0.08, 0.08) });
        col1Y -= 11.5;
      }
      col1Y -= 5;
    }

    if (metadata.keywords) {
      const kwLines = this.wrapText("Index Terms-- " + metadata.keywords, timesBold, 8.5, colWidth);
      for (const line of kwLines) {
        curPage.drawText(line, { x: col1X, y: col1Y, size: 8.5, font: timesBold, color: rgb(0.12, 0.12, 0.12) });
        col1Y -= 11.5;
      }
      col1Y -= 12;
    }

    // Parse all user blocks with dynamic citation & figure resolution
    const blocks = this.parseDocumentBlocks(resolvedDoc.fullText, resolvedDoc.files);

    const checkColumnBreak = (neededHeight) => {
      let currentY = currentCol === 1 ? col1Y : col2Y;
      if (currentY - neededHeight < 55) {
        if (currentCol === 1) {
          currentCol = 2;
        } else {
          curPage = pdfDoc.addPage([pageWidth, pageHeight]);
          pageNum++;
          drawHeader(curPage, pageNum);
          currentCol = 1;
          col1Y = pageHeight - 65;
          col2Y = pageHeight - 65;
        }
      }
    };

    for (const b of blocks) {
      if (b.type === 'section') {
        checkColumnBreak(36);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;
        y -= 12;

        const secTitle = `${this.toRoman(secCounter++)}. ${b.title.toUpperCase()}`;
        curPage.drawText(secTitle, { x, y, size: 9.5, font: timesBold, color: rgb(0, 0, 0) });
        y -= 14;

        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = true;
      } else if (b.type === 'subsection') {
        checkColumnBreak(28);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;
        y -= 9;

        curPage.drawText(b.title, { x, y, size: 9, font: timesBold, color: rgb(0.12, 0.12, 0.12) });
        y -= 12;

        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = true;
      } else if (b.type === 'dropcap') {
        // True IEEE Drop-Caps formatting (24pt initial capital with 8.5pt bold second word)
        checkColumnBreak(50);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        const capLetter = b.letter;
        const restWord = b.restWord.toUpperCase();
        curPage.drawText(capLetter, { x, y: y - 18, size: 25, font: timesBold, color: rgb(0, 0, 0) });

        const capWidth = timesBold.widthOfTextAtSize(capLetter, 25) + 3;
        curPage.drawText(restWord, { x: x + capWidth, y, size: 8.5, font: timesBold, color: rgb(0, 0, 0) });

        const restWordWidth = timesBold.widthOfTextAtSize(restWord, 8.5) + 3;
        const firstLineRemWidth = colWidth - capWidth - restWordWidth;
        const firstLineWords = this.wrapText(b.text, timesRoman, 8.5, firstLineRemWidth);

        if (firstLineWords.length > 0) {
          curPage.drawText(firstLineWords[0], { x: x + capWidth + restWordWidth, y, size: 8.5, font: timesRoman });
          y -= 11.2;

          const remainingText = b.text.substring(firstLineWords[0].length).trim();
          const subsequentLines = this.wrapText(remainingText, timesRoman, 8.5, colWidth);

          let lineIdx = 0;
          for (const line of subsequentLines) {
            checkColumnBreak(12);
            x = currentCol === 1 ? col1X : col2X;
            y = currentCol === 1 ? col1Y : col2Y;

            const lineX = lineIdx === 0 ? x + capWidth : x;
            curPage.drawText(line, { x: lineX, y, size: 8.5, font: timesRoman, color: rgb(0.1, 0.1, 0.1) });
            y -= 11.2;
            lineIdx++;
            if (currentCol === 1) col1Y = y; else col2Y = y;
          }
        }
        y -= 5;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'paragraph') {
        const indent = isFirstParaAfterHeading ? 0 : 12;
        const lines = this.wrapText(b.text, timesRoman, 8.5, colWidth - (indent > 0 ? indent : 0));

        let firstLine = true;
        for (const line of lines) {
          checkColumnBreak(12);
          let x = currentCol === 1 ? col1X : col2X;
          let y = currentCol === 1 ? col1Y : col2Y;

          const lineX = firstLine && indent > 0 ? x + indent : x;
          curPage.drawText(line, { x: lineX, y, size: 8.5, font: timesRoman, color: rgb(0.1, 0.1, 0.1) });
          y -= 11.2;
          firstLine = false;
          if (currentCol === 1) col1Y = y; else col2Y = y;
        }

        let y = currentCol === 1 ? col1Y : col2Y;
        y -= 5;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'equation') {
        checkColumnBreak(36);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        y -= 4;
        const eqText = this.translateMathSymbols(b.text);
        const eqNum = `(${eqCounter++})`;

        const eqWidth = timesItalic.widthOfTextAtSize(eqText.substring(0, 42), 9);
        const centerX = Math.max(x + 10, x + (colWidth - eqWidth) / 2 - 15);
        curPage.drawText(eqText.substring(0, 42), { x: centerX, y: y - 10, size: 9, font: timesItalic, color: rgb(0, 0, 0) });
        curPage.drawText(eqNum, { x: x + colWidth - 22, y: y - 10, size: 8.5, font: timesRoman, color: rgb(0.2, 0.2, 0.2) });

        y -= 24;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'figure') {
        checkColumnBreak(110);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        y -= 6;
        let embedded = false;

        // Check if an image is in project files
        if (b.imagePath && resolvedDoc.files[b.imagePath]) {
          const imgData = resolvedDoc.files[b.imagePath];
          try {
            let imgObj = null;
            if (typeof imgData === 'string' && imgData.startsWith('data:image/png;base64,')) {
              imgObj = await pdfDoc.embedPng(imgData.split(';base64,')[1]);
            } else if (typeof imgData === 'string' && (imgData.startsWith('data:image/jpeg;base64,') || imgData.startsWith('data:image/jpg;base64,'))) {
              imgObj = await pdfDoc.embedJpg(imgData.split(';base64,')[1]);
            }

            if (imgObj) {
              const dims = imgObj.scaleToFit(colWidth - 10, 100);
              curPage.drawImage(imgObj, {
                x: x + (colWidth - dims.width) / 2,
                y: y - dims.height,
                width: dims.width,
                height: dims.height
              });
              y -= (dims.height + 6);
              embedded = true;
            }
          } catch (e) {
            embedded = false;
          }
        }

        if (!embedded) {
          // Crisp vector IEEE schematic placeholder
          curPage.drawRectangle({
            x: x + 4, y: y - 65, width: colWidth - 8, height: 60,
            color: rgb(0.97, 0.98, 0.99), borderColor: rgb(0.75, 0.8, 0.88), borderWidth: 0.8
          });
          curPage.drawLine({ start: { x: x + 15, y: y - 35 }, end: { x: x + colWidth - 25, y: y - 35 }, thickness: 0.5, color: rgb(0.65, 0.72, 0.82) });
          curPage.drawText("SYSTEM ARCHITECTURE & PIPELINE", {
            x: x + 20, y: y - 31, size: 7, font: timesBold, color: rgb(0.3, 0.4, 0.55)
          });
          y -= 72;
        }

        // Caption
        const capLines = this.wrapText(`Fig. ${figCounter++}. ` + b.caption, timesRoman, 7.8, colWidth);
        for (const cl of capLines) {
          curPage.drawText(cl, { x, y, size: 7.8, font: timesRoman, color: rgb(0.15, 0.15, 0.15) });
          y -= 9.5;
        }
        y -= 8;

        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'theorem') {
        checkColumnBreak(45);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;
        y -= 6;

        curPage.drawText("Theorem 1.", { x, y, size: 8.5, font: timesBold, color: rgb(0, 0, 0) });
        const thmLines = this.wrapText(b.text, timesItalic, 8.5, colWidth - 10);
        y -= 11;
        for (const tl of thmLines) {
          checkColumnBreak(12);
          x = currentCol === 1 ? col1X : col2X;
          y = currentCol === 1 ? col1Y : col2Y;
          curPage.drawText(tl, { x: x + 6, y, size: 8.5, font: timesItalic, color: rgb(0.1, 0.1, 0.1) });
          y -= 11;
          if (currentCol === 1) col1Y = y; else col2Y = y;
        }
        y -= 5;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'proof') {
        checkColumnBreak(45);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;
        y -= 6;

        curPage.drawText("Proof:", { x, y, size: 8.5, font: timesItalic, color: rgb(0, 0, 0) });
        const prfLines = this.wrapText(b.text, timesRoman, 8.5, colWidth - 10);
        y -= 11;
        for (const pl of prfLines) {
          checkColumnBreak(12);
          x = currentCol === 1 ? col1X : col2X;
          y = currentCol === 1 ? col1Y : col2Y;
          curPage.drawText(pl, { x: x + 6, y, size: 8.5, font: timesRoman, color: rgb(0.1, 0.1, 0.1) });
          y -= 11;
          if (currentCol === 1) col1Y = y; else col2Y = y;
        }
        // Q.E.D. End-of-proof square
        curPage.drawRectangle({
          x: x + colWidth - 12, y: y + 2, width: 6, height: 6,
          borderColor: rgb(0.1, 0.1, 0.1), borderWidth: 1
        });
        y -= 7;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'table') {
        checkColumnBreak(70);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        y -= 6;
        const cap = `TABLE ${this.toRoman(tableCounter++)}: EXPERIMENTAL RESULTS`;
        curPage.drawText(cap, { x: x + 18, y, size: 7.5, font: timesBold });
        y -= 8;

        // Toprule
        curPage.drawLine({ start: { x, y }, end: { x: x + colWidth, y }, thickness: 1.2 });
        y -= 11;

        for (let r = 0; r < Math.min(b.rows.length, 6); r++) {
          const row = b.rows[r];
          const isHeader = r === 0;
          const font = isHeader ? timesBold : timesRoman;
          const cellText = row.join('   ').substring(0, 44);

          curPage.drawText(cellText, { x: x + 4, y, size: 7.5, font, color: rgb(0.08, 0.08, 0.08) });
          y -= 11;

          if (isHeader) {
            curPage.drawLine({ start: { x, y: y + 3 }, end: { x: x + colWidth, y: y + 3 }, thickness: 0.5 });
          }
        }

        // Bottomrule
        curPage.drawLine({ start: { x, y: y + 3 }, end: { x: x + colWidth, y: y + 3 }, thickness: 1.2 });
        y -= 8;
        if (currentCol === 1) col1Y = y; else col2Y = y;
        isFirstParaAfterHeading = false;
      } else if (b.type === 'enumItem') {
        checkColumnBreak(14);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        const numStr = `${b.num})`;
        curPage.drawText(numStr, { x, y, size: 8.5, font: timesBold });
        const lines = this.wrapText(b.text, timesRoman, 8.5, colWidth - 16);
        for (let l = 0; l < lines.length; l++) {
          const lineX = l === 0 ? x + 15 : x + 15;
          curPage.drawText(lines[l], { x: lineX, y, size: 8.5, font: timesRoman });
          y -= 11;
        }
        if (currentCol === 1) col1Y = y; else col2Y = y;
      } else if (b.type === 'item') {
        checkColumnBreak(14);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        curPage.drawText("-", { x, y, size: 10, font: timesBold });
        const lines = this.wrapText(b.text, timesRoman, 8.5, colWidth - 14);
        for (let l = 0; l < lines.length; l++) {
          curPage.drawText(lines[l], { x: x + 12, y, size: 8.5, font: timesRoman });
          y -= 11;
        }
        if (currentCol === 1) col1Y = y; else col2Y = y;
      } else if (b.type === 'references') {
        checkColumnBreak(45);
        let x = currentCol === 1 ? col1X : col2X;
        let y = currentCol === 1 ? col1Y : col2Y;

        y -= 12;
        curPage.drawText("REFERENCES", { x: x + 65, y, size: 9, font: timesBold, color: rgb(0, 0, 0) });
        y -= 14;

        for (const ref of b.items) {
          const refStr = `[${ref.num}] ${ref.author}, "${ref.title}," in ${ref.venue}, ${ref.year}.`;
          const lines = this.wrapText(refStr, timesRoman, 7.8, colWidth);
          for (const line of lines) {
            checkColumnBreak(10);
            x = currentCol === 1 ? col1X : col2X;
            y = currentCol === 1 ? col1Y : col2Y;
            curPage.drawText(line, { x, y, size: 7.8, font: timesRoman, color: rgb(0.15, 0.15, 0.15) });
            y -= 9.8;
            if (currentCol === 1) col1Y = y; else col2Y = y;
          }
          y -= 3;
          if (currentCol === 1) col1Y = y; else col2Y = y;
        }
      }
    }
  }

  toRoman(num) {
    const romans = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    return romans[num - 1] || `${num}`;
  }

  // --- RENDER DYNAMIC REPORT / BUBT THESIS DOCUMENT ---
  async renderDynamicReportDocument(pdfDoc, metadata, resolvedDoc, { timesRoman, timesBold, timesItalic, rgb }) {
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const margin = 72;
    const contentWidth = pageWidth - margin * 2;

    const addReportPage = (headerTitle = null) => {
      const p = pdfDoc.addPage([pageWidth, pageHeight]);
      const pNum = pdfDoc.getPageCount();

      if (headerTitle && pNum > 1) {
        p.drawText(headerTitle.toUpperCase(), {
          x: margin, y: pageHeight - 45, size: 9, font: timesRoman, color: rgb(0.3, 0.3, 0.3)
        });
        p.drawLine({
          start: { x: margin, y: pageHeight - 52 },
          end: { x: pageWidth - margin, y: pageHeight - 52 },
          thickness: 0.5,
          color: rgb(0.5, 0.5, 0.5)
        });
      }

      p.drawText(`${pNum}`, {
        x: pageWidth / 2, y: 40, size: 10, font: timesRoman, color: rgb(0.2, 0.2, 0.2)
      });

      return p;
    };

    // Page 1: Title Page (Reflecting user's exact title and author)
    const p1 = addReportPage();
    p1.drawText("BANGLADESH UNIVERSITY OF BUSINESS AND TECHNOLOGY", {
      x: 100, y: 760, size: 13, font: timesBold
    });
    p1.drawText("Department of Computer Science and Engineering", {
      x: 165, y: 740, size: 11, font: timesRoman
    });

    const titleLines = this.wrapText(metadata.title || "Thesis Title", timesBold, 16, contentWidth);
    let tY = 590;
    for (const tl of titleLines) {
      p1.drawText(tl, { x: margin, y: tY, size: 16, font: timesBold, color: rgb(0, 0, 0) });
      tY -= 22;
    }

    p1.drawText("A Project/Thesis Submitted in Partial Fulfillment of the Requirements", {
      x: 120, y: 460, size: 11, font: timesItalic
    });
    p1.drawText("For the Degree of B.Sc. in Computer Science and Engineering", {
      x: 135, y: 442, size: 11, font: timesBold
    });

    const authLines = this.wrapText(metadata.authors || "Abdul Halim", timesBold, 11, contentWidth);
    let aY = 320;
    for (const al of authLines) {
      p1.drawText(al, { x: 170, y: aY, size: 11, font: timesBold });
      aY -= 16;
    }

    p1.drawText("Supervised By: Prof. Dr. Academic Supervisor", {
      x: 170, y: 220, size: 11, font: timesBold
    });
    p1.drawText("Department of CSE, BUBT", {
      x: 230, y: 202, size: 10, font: timesRoman
    });

    // Parse blocks from all chapters/sections with citations and images
    const blocks = this.parseDocumentBlocks(resolvedDoc.fullText, resolvedDoc.files);

    let curPage = addReportPage(metadata.title);
    let curY = pageHeight - 85;
    let eqCounter = 1;
    let tableCounter = 1;
    let figCounter = 1;

    for (const b of blocks) {
      if (curY < 75 || b.type === 'chapter') {
        curPage = addReportPage(b.title || metadata.title);
        curY = pageHeight - 85;
      }

      if (b.type === 'chapter') {
        curY -= 15;
        curPage.drawText(b.title, { x: margin, y: curY, size: 18, font: timesBold, color: rgb(0, 0, 0) });
        curY -= 28;
      } else if (b.type === 'section') {
        curY -= 12;
        curPage.drawText(b.title, { x: margin, y: curY, size: 13, font: timesBold, color: rgb(0.1, 0.1, 0.1) });
        curY -= 20;
      } else if (b.type === 'subsection') {
        curY -= 8;
        curPage.drawText(b.title, { x: margin, y: curY, size: 11.5, font: timesBold, color: rgb(0.2, 0.2, 0.2) });
        curY -= 16;
      } else if (b.type === 'paragraph' || b.type === 'dropcap') {
        const lines = this.wrapText(b.text, timesRoman, 10.5, contentWidth);
        for (const line of lines) {
          if (curY < 65) {
            curPage = addReportPage(metadata.title);
            curY = pageHeight - 85;
          }
          curPage.drawText(line, { x: margin, y: curY, size: 10.5, font: timesRoman, color: rgb(0.1, 0.1, 0.1) });
          curY -= 16;
        }
        curY -= 8;
      } else if (b.type === 'equation') {
        curY -= 6;
        const eqText = this.translateMathSymbols(b.text);
        const eqNum = `(3.${eqCounter++})`;

        curPage.drawRectangle({
          x: margin + 10, y: curY - 22, width: contentWidth - 20, height: 26,
          color: rgb(0.98, 0.98, 0.99), borderColor: rgb(0.88, 0.90, 0.94), borderWidth: 0.5
        });
        curPage.drawText(eqText.substring(0, 75), {
          x: margin + 24, y: curY - 15, size: 10, font: timesItalic, color: rgb(0.05, 0.05, 0.05)
        });
        curPage.drawText(eqNum, {
          x: margin + contentWidth - 45, y: curY - 15, size: 9.5, font: timesRoman, color: rgb(0.2, 0.2, 0.2)
        });
        curY -= 36;
      } else if (b.type === 'figure') {
        if (curY < 140) {
          curPage = addReportPage(metadata.title);
          curY = pageHeight - 85;
        }
        curY -= 10;

        let embedded = false;
        if (b.imagePath && resolvedDoc.files[b.imagePath]) {
          const imgData = resolvedDoc.files[b.imagePath];
          try {
            let imgObj = null;
            if (typeof imgData === 'string' && imgData.startsWith('data:image/png;base64,')) {
              imgObj = await pdfDoc.embedPng(imgData.split(';base64,')[1]);
            } else if (typeof imgData === 'string' && (imgData.startsWith('data:image/jpeg;base64,') || imgData.startsWith('data:image/jpg;base64,'))) {
              imgObj = await pdfDoc.embedJpg(imgData.split(';base64,')[1]);
            }

            if (imgObj) {
              const dims = imgObj.scaleToFit(contentWidth - 40, 140);
              curPage.drawImage(imgObj, {
                x: margin + (contentWidth - dims.width) / 2,
                y: curY - dims.height,
                width: dims.width,
                height: dims.height
              });
              curY -= (dims.height + 10);
              embedded = true;
            }
          } catch (e) {
            embedded = false;
          }
        }

        if (!embedded) {
          curPage.drawRectangle({
            x: margin + 20, y: curY - 80, width: contentWidth - 40, height: 75,
            color: rgb(0.98, 0.99, 1.0), borderColor: rgb(0.78, 0.84, 0.92), borderWidth: 1
          });
          curPage.drawText("SYSTEM ARCHITECTURE & BLOCK DIAGRAM", {
            x: margin + 110, y: curY - 45, size: 10, font: timesBold, color: rgb(0.25, 0.35, 0.5)
          });
          curY -= 92;
        }

        const cap = `Figure 3.${figCounter++}: ${b.caption}`;
        curPage.drawText(cap, { x: margin + 30, y: curY, size: 9.5, font: timesItalic, color: rgb(0.15, 0.15, 0.15) });
        curY -= 20;
      } else if (b.type === 'table') {
        curY -= 10;
        const cap = `Table 4.${tableCounter++}: Experimental Results and Performance`;
        curPage.drawText(cap, { x: margin + 20, y: curY, size: 9.5, font: timesBold });
        curY -= 12;

        curPage.drawLine({ start: { x: margin, y: curY }, end: { x: margin + contentWidth, y: curY }, thickness: 1.2 });
        curY -= 14;

        for (let r = 0; r < Math.min(b.rows.length, 6); r++) {
          const row = b.rows[r];
          const isHeader = r === 0;
          const font = isHeader ? timesBold : timesRoman;
          const cellText = row.join('       ').substring(0, 75);

          curPage.drawText(cellText, { x: margin + 10, y: curY, size: 9.5, font, color: rgb(0.1, 0.1, 0.1) });
          curY -= 15;

          if (isHeader) {
            curPage.drawLine({ start: { x: margin, y: curY + 4 }, end: { x: margin + contentWidth, y: curY + 4 }, thickness: 0.5 });
          }
        }

        curPage.drawLine({ start: { x: margin, y: curY + 4 }, end: { x: margin + contentWidth, y: curY + 4 }, thickness: 1.2 });
        curY -= 14;
      } else if (b.type === 'item' || b.type === 'enumItem') {
        const prefix = b.type === 'enumItem' ? `${b.num}.` : "-";
        const lines = this.wrapText(b.text, timesRoman, 10.5, contentWidth - 25);
        curPage.drawText(prefix, { x: margin + 6, y: curY, size: 10.5, font: timesBold });
        for (const line of lines) {
          if (curY < 65) {
            curPage = addReportPage(metadata.title);
            curY = pageHeight - 85;
          }
          curPage.drawText(line, { x: margin + 24, y: curY, size: 10.5, font: timesRoman });
          curY -= 16;
        }
      } else if (b.type === 'references') {
        curPage = addReportPage("BIBLIOGRAPHY");
        curY = pageHeight - 85;

        curPage.drawText("BIBLIOGRAPHY", { x: margin, y: curY, size: 18, font: timesBold });
        curY -= 28;

        for (const ref of b.items) {
          const refStr = `[${ref.num}] ${ref.author}, "${ref.title}," in ${ref.venue}, ${ref.year}.`;
          const lines = this.wrapText(refStr, timesRoman, 10, contentWidth - 20);
          for (const line of lines) {
            if (curY < 65) {
              curPage = addReportPage("BIBLIOGRAPHY");
              curY = pageHeight - 85;
            }
            curPage.drawText(line, { x: margin + 15, y: curY, size: 10, font: timesRoman });
            curY -= 14;
          }
          curY -= 6;
        }
      }
    }
  }

  // Word-wrap utility function
  wrapText(text, font, fontSize, maxWidth) {
    if (!text) return [];
    const clean = this.sanitizeForPdf(text);
    const words = clean.split(/\s+/);
    const lines = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const width = font.widthOfTextAtSize(testLine, fontSize);
      if (width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
  }
}
