// Latexleaf Standalone Compiler Server & SyncTeX Parser
// Zero external dependencies - runs directly with Node.js built-in modules.

import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile, execFileSync } from 'child_process';
import zlib from 'zlib';

const PORT = process.env.PORT || 4000;
const ALLOWED_ENGINES = new Set(['pdflatex', 'xelatex', 'lualatex']);

function detectEngine(engine = 'pdflatex') {
  if (!ALLOWED_ENGINES.has(engine)) return null;
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, [engine], { stdio: 'pipe', encoding: 'utf-8' });
    return out.trim().split('\n')[0].trim() || null;
  } catch {
    return null;
  }
}

const defaultTexPath = detectEngine('pdflatex');
console.log(`[Latexleaf Server] Detected TeX Engine: ${defaultTexPath || 'Not installed in PATH (Fallback Mode)'}`);

function resolveInsideDir(baseDir, unsafePath) {
  const cleanRel = String(unsafePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, cleanRel);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Invalid file path: ${unsafePath}`);
  }
  return resolvedTarget;
}

function parseSyncTexFile(synctexPath) {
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
        tagToFile[inputMatch[1]] = path.basename(inputMatch[2]);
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

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      hasTexLive: !!defaultTexPath,
      texPath: defaultTexPath,
      platform: process.platform
    }));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/compile') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 20 * 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        const files = data.files && typeof data.files === 'object' ? data.files : {};
        const engine = ALLOWED_ENGINES.has(data.engine) ? data.engine : 'pdflatex';
        const mainFile = String(data.mainFile || 'main.tex').replace(/\\/g, '/').replace(/^\/+/, '');
        const enginePath = engine === 'pdflatex' ? defaultTexPath : detectEngine(engine);

        if (!enginePath) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: false,
            message: `TeX engine "${engine}" not found on server. Using in-browser fallback.`,
            fallback: true
          }));
          return;
        }

        const jobId = 'job_' + Date.now();
        const tmpDir = path.join(os.tmpdir(), 'latexleaf', jobId);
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

        const safeMainPath = resolveInsideDir(tmpDir, mainFile);
        const mainRel = path.relative(tmpDir, safeMainPath);
        const baseName = path.basename(mainRel, path.extname(mainRel));
        const mainDir = path.dirname(safeMainPath);

        const args = ['-synctex=1', '-interaction=nonstopmode', '-halt-on-error', path.basename(mainRel)];
        execFile(engine, args, { cwd: mainDir, timeout: 30000 }, (error, stdout, stderr) => {
          const logPath = path.join(mainDir, `${baseName}.log`);
          const pdfPath = path.join(mainDir, `${baseName}.pdf`);
          const synctexGzPath = path.join(mainDir, `${baseName}.synctex.gz`);
          const synctexPlainPath = path.join(mainDir, `${baseName}.synctex`);

          const logContent = fs.existsSync(logPath)
            ? fs.readFileSync(logPath, 'utf-8')
            : `${stdout || ''}\n${stderr || ''}`.trim();
          const pdfExists = fs.existsSync(pdfPath);

          let synctexBlocks = [];
          if (fs.existsSync(synctexGzPath)) {
            synctexBlocks = parseSyncTexFile(synctexGzPath);
          } else if (fs.existsSync(synctexPlainPath)) {
            synctexBlocks = parseSyncTexFile(synctexPlainPath);
          }

          const pdfBase64 = pdfExists
            ? 'data:application/pdf;base64,' + fs.readFileSync(pdfPath).toString('base64')
            : null;

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: pdfExists && !error,
            pdfUrl: pdfBase64,
            log: logContent,
            synctex: { blocks: synctexBlocks }
          }));

          setTimeout(() => {
            try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
          }, 60000);
        });
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`Latexleaf Compiler Server active at http://localhost:${PORT}`);
});
