const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const js = fs.readFileSync('js/app.js', 'utf8');

// Extract bindEvents method
const bindEventsMatch = js.match(/bindEvents\(\)\s*\{([\s\S]*?)\n\s*\}\n\s*\/\/ ---/);
if (!bindEventsMatch) {
  console.log('Could not find bindEvents method');
  process.exit(1);
}

const bindEventsCode = bindEventsMatch[1];
const lines = bindEventsCode.split('\n');

const domProps = new Map();
// Extract cacheDom
const cacheDomMatch = js.match(/cacheDom\(\)\s*\{([\s\S]*?)\n\s*\}/);
if (cacheDomMatch) {
  for (const line of cacheDomMatch[1].split('\n')) {
    const m = line.match(/(\w+):\s*document\.getElementById\(['"]([^'"]+)['"]\)/);
    if (m) {
      domProps.set(m[1], m[2]);
    }
  }
}

console.log('Checking listeners in bindEvents:');
let errorCount = 0;
lines.forEach((line, idx) => {
  // Check this.dom.xxx.addEventListener
  const m = line.match(/this\.dom\.(\w+)\.addEventListener/);
  if (m) {
    const prop = m[1];
    const targetId = domProps.get(prop);
    const exists = targetId ? (html.includes(`id="${targetId}"`) || html.includes(`id='${targetId}'`)) : false;
    if (!exists) {
      console.log(`ERROR line ${idx + 1}: this.dom.${prop} (id: ${targetId}) does NOT exist in index.html!`);
      errorCount++;
    }
  }

  // Check document.getElementById('xxx').addEventListener
  const m2 = line.match(/document\.getElementById\(['"]([^'"]+)['"]\)\.addEventListener/);
  if (m2) {
    const id = m2[1];
    const exists = html.includes(`id="${id}"`) || html.includes(`id='${id}'`);
    if (!exists) {
      console.log(`ERROR line ${idx + 1}: document.getElementById('${id}') does NOT exist in index.html!`);
      errorCount++;
    }
  }
});

console.log(`\nTotal potential crash points: ${errorCount}`);
