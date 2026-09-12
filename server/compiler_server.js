// Latexleaf Standalone Compiler Server & SyncTeX Parser
// Zero external dependencies - runs directly with Node.js built-in modules!

import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { exec, execSync } from 'child_process';
import zlib from 'zlib';

const PORT = process.env.PORT || 4000;

// Check if LaTeX engine is installed
function checkTexEngine() {
  try {
    const cmd = process.platform === 'win32' ? 'where pdflatex' : 'which pdflatex';
    const out = execSync(cmd, { stdio: 'pipe', encoding: 'utf-8' });
    return out.trim().split('\n')[0].trim();
  } catch (e) {
    return null;
  }
}

const texPath = checkTexEngine();
console.log(`[Latexleaf Server] Detected TeX Engine: ${texPath || 'Not installed in PATH (Running in Fallback Mode)'}`);

// Helper: Parse .synctex or .synctex.gz into JSON coordinate blocks
function parseSyncTexFile(synctexGzPath) {
  const blocks = [];
  try {
    let content = '';
    if (synctexGzPath.endsWith('.gz')) {
      const buf = fs.readFileSync(synctexGzPath);
      content = zlib.gunzipSync(buf).toString('utf-8');
    } else {
      content = fs.readFileSync(synctexGzPath, 'utf-8');
    }

    const lines = content.split('\n');
    let curPage = 1;
    let curFile = 'main.tex';
    const tagToFile = {};

    for (const line of lines) {
      // Input files mapping: Input:1:./main.tex
      const inputMatch = line.match(/^Input:(\d+):(.*)/);
      if (inputMatch) {
        tagToFile[inputMatch[1]] = path.basename(inputMatch[2]);
        continue;
      }

      // Page change: {1
      const pageMatch = line.match(/^{(\d+)/);
      if (pageMatch) {
        curPage = parseInt(pageMatch[1], 10);
        continue;
      }

      // SyncTeX node record: x<tag>,<line>:<x>,<y>
      const nodeMatch = line.match(/^[xvk](\d+),(\d+):(-?\d+),(-?\d+)/);
      if (nodeMatch) {
        const fileTag = nodeMatch[1];
        const lineNum = parseInt(nodeMatch[2], 10);
        const x = parseInt(nodeMatch[3], 10) / 65536; // convert from sp (scaled points) to bp/pt
        const y = parseInt(nodeMatch[4], 10) / 65536;

        blocks.push({
          page: curPage,
          file: tagToFile[fileTag] || curFile,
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
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // Health check
  if (req.method === 'GET' && req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      hasTexLive: !!texPath,
      texPath: texPath,
      platform: process.platform
    }));
    return;
  }

  // Compile endpoint
  if (req.method === 'POST' && req.url === '/api/compile') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const { files, engine = 'pdflatex', mainFile = 'main.tex' } = data;

        if (!texPath) {
          // No local TeX Live installed -> notify client to use in-browser high-fidelity generator
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: false,
            message: 'No TeX Live found on server. Using in-browser high-fidelity fallback.',
            fallback: true
          }));
          return;
        }

        // Create isolated temp workspace
        const jobId = 'job_' + Date.now();
        const tmpDir = path.join(os.tmpdir(), 'latexleaf', jobId);
        fs.mkdirSync(tmpDir, { recursive: true });

        // Write all project files to temp workspace
        for (const [filePath, content] of Object.entries(files)) {
          const fullPath = path.join(tmpDir, filePath);
          fs.mkdirSync(path.dirname(fullPath), { recursive: true });
          fs.writeFileSync(fullPath, content, 'utf-8');
        }

        // Run TeX Live command
        const compileCmd = `${engine} -synctex=1 -interaction=nonstopmode -halt-on-error "${mainFile}"`;
        console.log(`[Latexleaf Server] Running: ${compileCmd} in ${tmpDir}`);

        exec(compileCmd, { cwd: tmpDir, timeout: 30000 }, (error, stdout, stderr) => {
          const logPath = path.join(tmpDir, 'main.log');
          const pdfPath = path.join(tmpDir, 'main.pdf');
          const synctexGzPath = path.join(tmpDir, 'main.synctex.gz');

          const logContent = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf-8') : stdout + '\n' + stderr;
          const pdfExists = fs.existsSync(pdfPath);

          let synctexBlocks = [];
          if (fs.existsSync(synctexGzPath)) {
            synctexBlocks = parseSyncTexFile(synctexGzPath);
          }

          let pdfBase64 = null;
          if (pdfExists) {
            pdfBase64 = 'data:application/pdf;base64,' + fs.readFileSync(pdfPath).toString('base64');
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: pdfExists && !error,
            pdfUrl: pdfBase64,
            log: logContent,
            synctex: { blocks: synctexBlocks }
          }));

          // Clean up temp workspace in background
          setTimeout(() => {
            try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
          }, 60000);
        });

      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`  Latexleaf Compiler Server active at http://localhost:${PORT}`);
  console.log(`=======================================================`);
});
