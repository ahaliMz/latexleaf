const fs = require('fs');

const html = fs.readFileSync('index.html', 'utf8');
const jsApp = fs.readFileSync('js/app.js', 'utf8');
const jsFM = fs.readFileSync('js/file_manager.js', 'utf8');
const jsEditor = fs.readFileSync('js/editor_monaco.js', 'utf8');
const jsPDF = fs.readFileSync('js/pdf_viewer.js', 'utf8');

const allJs = jsApp + '\n' + jsFM + '\n' + jsEditor + '\n' + jsPDF;

const idMatches = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const uniqueIds = Array.from(new Set(idMatches));

console.log('Total IDs:', uniqueIds.length);

const unreferenced = [];
for (const id of uniqueIds) {
  if (!allJs.includes(id)) {
    unreferenced.push(id);
  }
}

console.log('Unreferenced IDs in JS (' + unreferenced.length + '):');
console.log(JSON.stringify(unreferenced, null, 2));

// Also check all buttons in html
const buttonMatches = [...html.matchAll(/<button[^>]*>/g)].map(m => m[0]);
console.log('\nTotal <button> elements:', buttonMatches.length);
const unhandledButtons = [];
for (const btn of buttonMatches) {
  const idMatch = btn.match(/id="([^"]+)"/);
  const dataAction = btn.match(/data-([a-z-]+)="([^"]+)"/);
  const id = idMatch ? idMatch[1] : null;
  if (id && !allJs.includes(id)) {
    unhandledButtons.push(btn);
  } else if (!id && !dataAction && !btn.includes('class="ol-avatar') && !btn.includes('tab-close-btn')) {
    unhandledButtons.push(btn);
  }
}
console.log('Potentially unhandled buttons (' + unhandledButtons.length + '):');
unhandledButtons.forEach(b => console.log('  ' + b));
