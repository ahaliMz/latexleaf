// Shared TeX Live Compilation Runner & SyncTeX Parser (Zero External Dependencies)
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile, execFileSync } from 'child_process';
import zlib from 'zlib';

export const ALLOWED_ENGINES = new Set(['pdflatex', 'xelatex', 'lualatex']);

export function detectEngine(engine = 'pdflatex') {
  if (engine !== 'bibtex' && engine !== 'biber' && !ALLOWED_ENGINES.has(engine)) return null;
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, [engine], { stdio: 'pipe', encoding: 'utf-8' });
    return out.trim().split('\n')[0].trim() || null;
  } catch {
    return null;
  }
}

function execAsync(bin, args, opts) {
  return new Promise((resolve) => {
    execFile(bin, args, opts, (error, stdout, stderr) => {
      resolve({ error, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

export function resolveInsideDir(baseDir, unsafePath) {
  const cleanRel = String(unsafePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanRel);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Invalid file path: ${unsafePath}`);
  }
  return resolvedTarget;
}

export function parseSyncTexFile(synctexPath, mainDir = '') {
  const blocks = [];
  try {
    const content = synctexPath.endsWith('.gz')
      ? zlib.gunzipSync(fs.readFileSync(synctexPath)).toString('utf-8')
      : fs.readFileSync(synctexPath, 'utf-8');

    const lines = content.split('\n');
    let curPage = 1;
    const tagToFile = {};

    for (const line of lines) {
      const inputMatch = line.match(/^Input:(\d+):(.*)/);
      if (inputMatch) {
        const rawPath = inputMatch[2].trim().replace(/\\/g, '/');
        const rel = mainDir ? path.relative(mainDir, rawPath).replace(/\\/g, '/') : rawPath;
        tagToFile[inputMatch[1]] = rel.startsWith('..') ? path.basename(rawPath) : rel.replace(/^\.\//, '');
        continue;
      }

      const pageMatch = line.match(/^{(\d+)/);
      if (pageMatch) {
        curPage = parseInt(pageMatch[1], 10);
        continue;
      }

      const nodeMatch = line.match(/^[xvk](\d+),(\d+):(-?\d+),(-?\d+)/);
      if (nodeMatch) {
        const fileTag = nodeMatch[1];
        const lineNum = parseInt(nodeMatch[2], 10);
        const x = parseInt(nodeMatch[3], 10) / 65536;
        const y = parseInt(nodeMatch[4], 10) / 65536;

        blocks.push({
          page: curPage,
          file: tagToFile[fileTag] || 'main.tex',
          line: lineNum,
          x: Math.max(0, x),
          y: Math.max(0, y),
          w: 400,
          h: 18
        });
      }
    }
  } catch (e) {
    console.warn('[SyncTeX] Failed to parse synctex file:', e.message);
  }
  return blocks;
}

export function runTexCompile({ files = {}, engine = 'pdflatex', mainFile = 'main.tex' }) {
  return new Promise((resolve, reject) => {
    const safeEngine = ALLOWED_ENGINES.has(engine) ? engine : 'pdflatex';
    const enginePath = detectEngine(safeEngine);

    if (!enginePath) {
      resolve({
        success: false,
        fallback: true,
        message: `TeX engine "${safeEngine}" not found on server. Using browser vector PDF compiler.`
      });
      return;
    }

    const jobId = 'job_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const tmpDir = path.join(os.tmpdir(), 'latexleaf', jobId);

    try {
      fs.mkdirSync(tmpDir, { recursive: true });

      for (const [filePath, content] of Object.entries(files)) {
        if (typeof content !== 'string') continue;
        const fullPath = resolveInsideDir(tmpDir, filePath);
        fs.mkdirSync(path.dirname(fullPath), { recursive: true });
        if (content.startsWith('data:') && content.includes(';base64,')) {
          const b64 = content.split(';base64,')[1];
          fs.writeFileSync(fullPath, Buffer.from(b64, 'base64'));
        } else {
          fs.writeFileSync(fullPath, content, 'utf-8');
        }
      }

      const cleanMain = String(mainFile || 'main.tex').replace(/\\/g, '/').replace(/^\/+/, '');
      const safeMainPath = resolveInsideDir(tmpDir, cleanMain);
      const mainRel = path.relative(tmpDir, safeMainPath);
      const baseName = path.basename(mainRel, path.extname(mainRel));
      const mainDir = path.dirname(safeMainPath);
      const texArgs = ['-no-shell-escape', '-synctex=1', '-interaction=nonstopmode', '-halt-on-error', path.basename(mainRel)];

      const hasBib = Object.keys(files).some(f => f.endsWith('.bib')) ||
        Object.values(files).some(c => typeof c === 'string' && /\\(?:bibliography|addbibresource)\{/.test(c));
      const usesBiber = Object.values(files).some(c => typeof c === 'string' && /\\usepackage(?:\[[^\]]*\])?\{biblatex\}/.test(c));

      (async () => {
        const logs = [];
        let lastRun = await execAsync(safeEngine, texArgs, { cwd: mainDir, timeout: 30000 });
        logs.push(lastRun.stdout, lastRun.stderr);

        if (!lastRun.error && hasBib) {
          const bibTool = usesBiber ? 'biber' : 'bibtex';
          if (detectEngine(bibTool)) {
            const bibRun = await execAsync(bibTool, [baseName], { cwd: mainDir, timeout: 15000 });
            logs.push(bibRun.stdout, bibRun.stderr);
            lastRun = await execAsync(safeEngine, texArgs, { cwd: mainDir, timeout: 30000 });
            logs.push(lastRun.stdout, lastRun.stderr);
          }
        }

        // Second/final pass for TOC, cross-references, and page numbers
        const needsRerun = /\\(?:tableofcontents|listoffigures|listoftables|ref|eqref|pageref)\b/.test(
          Object.values(files).filter(v => typeof v === 'string').join('\n')
        );
        if (!lastRun.error && (hasBib || needsRerun)) {
          lastRun = await execAsync(safeEngine, texArgs, { cwd: mainDir, timeout: 30000 });
          logs.push(lastRun.stdout, lastRun.stderr);
        }

        const logPath = path.join(mainDir, `${baseName}.log`);
        const pdfPath = path.join(mainDir, `${baseName}.pdf`);
        const synctexGzPath = path.join(mainDir, `${baseName}.synctex.gz`);
        const synctexPlainPath = path.join(mainDir, `${baseName}.synctex`);

        const logContent = fs.existsSync(logPath)
          ? fs.readFileSync(logPath, 'utf-8')
          : logs.filter(Boolean).join('\n').trim();
        const pdfExists = fs.existsSync(pdfPath);

        let synctexBlocks = [];
        if (fs.existsSync(synctexGzPath)) {
          synctexBlocks = parseSyncTexFile(synctexGzPath, mainDir);
        } else if (fs.existsSync(synctexPlainPath)) {
          synctexBlocks = parseSyncTexFile(synctexPlainPath, mainDir);
        }

        const pdfBase64 = pdfExists
          ? 'data:application/pdf;base64,' + fs.readFileSync(pdfPath).toString('base64')
          : null;

        resolve({
          success: pdfExists && !lastRun.error,
          pdfUrl: pdfBase64,
          log: logContent,
          synctex: { blocks: synctexBlocks }
        });

        setTimeout(() => {
          try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        }, 60000);
      })().catch(err => reject(err));
    } catch (err) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
      reject(err);
    }
  });
}
