const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('js/app.js', 'utf8');

// Find all document.getElementById in app.js
const idMatches = [...js.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]);
const missingIds = [...new Set(idMatches)].filter(id => !html.includes('id="' + id + '"') && !html.includes("id='" + id + "'"));

console.log('Missing IDs referenced in app.js:', missingIds);

// Extract cacheDom mapping
const cacheDomMatch = js.match(/cacheDom\(\)\s*\{([\s\S]*?)\n\s*\}/);
if (cacheDomMatch) {
  const lines = cacheDomMatch[1].split('\n');
  for (const line of lines) {
    const m = line.match(/(\w+):\s*document\.getElementById\(['"]([^'"]+)['"]\)/);
    if (m) {
      const prop = m[1];
      const id = m[2];
      if (!html.includes('id="' + id + '"') && !html.includes("id='" + id + "'")) {
        console.log(`DOM property 'this.dom.${prop}' points to missing ID '${id}'`);
      }
    }
  }
}
