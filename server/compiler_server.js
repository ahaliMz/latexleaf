// Latexleaf Standalone Compiler Server (Port 4000)
import http from 'http';
import { detectEngine, runTexCompile } from './tex_runner.js';

const PORT = process.env.PORT || 4000;
const defaultTexPath = detectEngine('pdflatex');
console.log(`[Latexleaf Compiler] Detected TeX Engine: ${defaultTexPath || 'Not installed in PATH (Fallback Mode)'}`);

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
      if (body.length > 20 * 1024 * 1024) req.destroy();
    });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body || '{}');
        const result = await runTexCompile({
          files: data.files || {},
          engine: data.engine || 'pdflatex',
          mainFile: data.mainFile || 'main.tex'
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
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
