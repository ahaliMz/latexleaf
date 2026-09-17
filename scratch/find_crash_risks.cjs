const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('js/app.js', 'utf8');

const domProps = new Map();
const cacheDomMatch = js.match(/cacheDom\(\)\s*\{([\s\S]*?)\n\s*\}/);
if (cacheDomMatch) {
  for (const line of cacheDomMatch[1].split('\n')) {
    const m = line.match(/(\w+):\s*document\.getElementById\(['"]([^'"]+)['"]\)/);
    if (m) domProps.set(m[1], m[2]);
  }
}

// Find all occurrences of this.dom.xxx.addEventListener
const regex = /(if\s*\([^)]*this\.dom\.(\w+)[^)]*\)\s*\{[^}]*)?this\.dom\.(\w+)\.addEventListener/g;
let match;
let crashRisk = [];

const lines = js.split('\n');
lines.forEach((line, idx) => {
  const m = line.match(/this\.dom\.(\w+)\.addEventListener/);
  if (m) {
    const prop = m[1];
    const prevLine = idx > 0 ? lines[idx - 1] : '';
    const hasIf = prevLine.includes(`if (this.dom.${prop})`) || prevLine.includes(`if (${prop})`) || line.includes(`if (this.dom.${prop})`);
    const id = domProps.get(prop);
    const inHtml = id ? (html.includes(`id="${id}"`) || html.includes(`id='${id}'`)) : false;
    if (!hasIf && !inHtml) {
      crashRisk.push({ line: idx + 1, prop, id });
    }
  }
});

console.log('CRASH RISKS (unguarded & missing in HTML):', crashRisk);
process.exit(crashRisk.length > 0 ? 1 : 0);
