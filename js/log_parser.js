// Log Parser - LaTeX stdout log analyzer & error extractor

export class LogParser {
  static parse(rawLog, defaultFile = 'main.tex') {
    const errors = [];
    const warnings = [];
    const lines = (rawLog || '').split('\n');

    let currentFile = defaultFile;
    const fileStack = [defaultFile];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Track file stack cleanly via TeX log parentheses
      let parenIdx = 0;
      while (parenIdx < line.length) {
        if (line[parenIdx] === '(') {
          const rest = line.slice(parenIdx + 1);
          const fileOpenMatch = rest.match(/^(\.\/)?([a-zA-Z0-9_\-/\\]+\.(?:tex|sty|cls|bbl))/);
          if (fileOpenMatch) {
            currentFile = fileOpenMatch[2].replace(/\\/g, '/');
            fileStack.push(currentFile);
            parenIdx += 1 + fileOpenMatch[0].length;
            continue;
          }
        } else if (line[parenIdx] === ')' && fileStack.length > 1) {
          fileStack.pop();
          currentFile = fileStack[fileStack.length - 1];
        }
        parenIdx++;
      }

      // 1. Fatal LaTeX Errors: Lines starting with "!"
      if (line.startsWith('!')) {
        let errorMsg = line.substring(1).trim();
        let lineNum = null;
        let snippet = '';

        // Check next few lines for "l.<number>" which denotes line number
        for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
          const lineMatch = lines[j].match(/^l\.(\d+)(.*)/);
          if (lineMatch) {
            lineNum = parseInt(lineMatch[1], 10);
            snippet = lineMatch[2].trim();
            break;
          }
        }

        // Check for missing package
        const missingPkgMatch = errorMsg.match(/File `([^']+)' not found/);
        if (missingPkgMatch) {
          errorMsg = `Missing package/file: ${missingPkgMatch[1]}`;
        }

        errors.push({
          type: 'error',
          file: currentFile,
          line: lineNum || 1,
          message: errorMsg,
          snippet: snippet
        });
      }

      // 2. LaTeX Warnings
      else if (line.includes('LaTeX Warning:') || line.includes('Package ') && line.includes('Warning:')) {
        let warnMsg = line.replace(/.*Warning:\s*/, '').trim();
        let lineNum = null;

        // Try extracting line number from warning e.g. "input line 45."
        const lineMatch = line.match(/line (\d+)/i) || (lines[i + 1] && lines[i + 1].match(/line (\d+)/i));
        if (lineMatch) {
          lineNum = parseInt(lineMatch[1], 10);
        }

        warnings.push({
          type: 'warning',
          file: currentFile,
          line: lineNum || 1,
          message: warnMsg
        });
      }

      // 3. Overfull / Underfull boxes
      else if (line.startsWith('Overfull \\hbox') || line.startsWith('Underfull \\hbox')) {
        const match = line.match(/at lines (\d+)--(\d+)/) || line.match(/at line (\d+)/);
        const lineNum = match ? parseInt(match[1], 10) : null;
        warnings.push({
          type: 'warning',
          file: currentFile,
          line: lineNum || 1,
          message: line.trim()
        });
      }
    }

    return {
      errorCount: errors.length,
      warningCount: warnings.length,
      errors,
      warnings,
      raw: rawLog
    };
  }
}
