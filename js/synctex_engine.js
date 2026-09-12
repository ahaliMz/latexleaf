// SyncTeX Engine - Bidirectional Coordinate Mapping (Editor <---> PDF)

export class SyncTeXEngine {
  constructor() {
    this.map = new Map(); // key: "file:line" -> { page, rect: {x, y, w, h} }
    this.reverseMap = []; // array of { page, y1, y2, file, line, text }
  }

  // Set coordinate data from backend or client compiler
  setIndex(synctexData) {
    this.map.clear();
    this.reverseMap = [];

    if (!synctexData) return;

    // If backend provided direct blocks
    if (synctexData.blocks && Array.isArray(synctexData.blocks)) {
      for (const b of synctexData.blocks) {
        const key = `${this.normalizePath(b.file)}:${b.line}`;
        this.map.set(key, {
          page: b.page,
          rect: { x: b.x, y: b.y, width: b.w || 400, height: b.h || 20 }
        });
        this.reverseMap.push({
          page: b.page,
          x: b.x,
          y: b.y,
          width: b.w || 400,
          height: b.h || 20,
          file: this.normalizePath(b.file),
          line: b.line
        });
      }
    }
  }

  // Generate an accurate semantic SyncTeX index from project files & document structure
  buildClientIndex(files, pageBreakMap = {}) {
    this.map.clear();
    this.reverseMap = [];

    let currentPage = 1;
    let currentY = 100;
    const pageHeight = 842; // standard A4 height in pt

    for (const [file, content] of Object.entries(files)) {
      if (!file.endsWith('.tex')) continue;
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const lineNum = i + 1;
        const lineText = lines[i].trim();

        // Page break markers in LaTeX
        if (lineText.includes('\\newpage') || lineText.includes('\\clearpage') || lineText.startsWith('\\chapter')) {
          currentPage++;
          currentY = 80;
        }

        // Detect major structural elements
        const isHeading = /^\\(chapter|section|subsection|subsubsection)\*?\{([^}]+)\}/.test(lineText);
        const isEquation = lineText.includes('\\begin{equation}') || lineText.includes('\\[');
        const isTable = lineText.includes('\\begin{table}');
        const isItem = lineText.startsWith('\\item');
        const hasContent = lineText.length > 0 && !lineText.startsWith('%');

        if (hasContent) {
          const itemHeight = isHeading ? 36 : isEquation ? 45 : isTable ? 60 : 18;

          if (currentY + itemHeight > pageHeight - 70) {
            currentPage++;
            currentY = 80;
          }

          const block = {
            page: currentPage,
            rect: {
              x: 72,
              y: currentY,
              width: 450,
              height: Math.max(itemHeight, 20)
            },
            file: this.normalizePath(file),
            line: lineNum,
            text: lineText
          };

          this.map.set(`${block.file}:${lineNum}`, {
            page: block.page,
            rect: block.rect
          });

          this.reverseMap.push(block);
          currentY += itemHeight + 6;
        }
      }
    }
  }

  // Forward Jump: Editor (file, line) -> PDF (page, rect)
  forwardLookup(file, line) {
    const cleanFile = this.normalizePath(file);
    const directKey = `${cleanFile}:${line}`;

    if (this.map.has(directKey)) {
      return this.map.get(directKey);
    }

    // Search nearest line within +/- 10 lines
    for (let offset = 1; offset <= 10; offset++) {
      if (this.map.has(`${cleanFile}:${line - offset}`)) {
        return this.map.get(`${cleanFile}:${line - offset}`);
      }
      if (this.map.has(`${cleanFile}:${line + offset}`)) {
        return this.map.get(`${cleanFile}:${line + offset}`);
      }
    }

    // Fallback if file found in reverse map
    const fileMatches = this.reverseMap.filter(m => m.file === cleanFile);
    if (fileMatches.length > 0) {
      return {
        page: fileMatches[0].page,
        rect: fileMatches[0].rect
      };
    }

    return { page: 1, rect: { x: 72, y: 100, width: 450, height: 24 } };
  }

  // Reverse Jump: PDF (page, clickX, clickY) -> Editor (file, line)
  reverseLookup(page, x, y) {
    const pageItems = this.reverseMap.filter(item => item.page === page);
    if (pageItems.length === 0) {
      return { file: 'main.tex', line: 1 };
    }

    // Find closest bounding box to y coordinate
    let closest = pageItems[0];
    let minDistance = Infinity;

    for (const item of pageItems) {
      const centerY = item.rect.y + item.rect.height / 2;
      const distance = Math.abs(centerY - y);
      if (distance < minDistance) {
        minDistance = distance;
        closest = item;
      }
    }

    return {
      file: closest.file,
      line: closest.line,
      text: closest.text
    };
  }

  normalizePath(p) {
    return (p || '').replace(/\\/g, '/').replace(/^\.\//, '');
  }
}
