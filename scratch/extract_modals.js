const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');

function extractModal(id) {
  const startTag = `id="${id}"`;
  const idx = html.indexOf(startTag);
  if (idx === -1) return `NOT FOUND: ${id}`;
  // Find start of div
  const divStart = html.lastIndexOf('<div', idx);
  // Find end of section/div roughly
  const chunk = html.slice(divStart, divStart + 4000);
  const ids = [...chunk.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
  const buttons = [...chunk.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(m => m[0].replace(/<[^>]+>/g, '').trim());
  const inputs = [...chunk.matchAll(/<(input|select)[^>]*id="([^"]+)"/g)].map(m => `<${m[1]} id="${m[2]}">`);
  return { id, ids, buttons, inputs };
}

['settingsModal', 'historyModal', 'reviewModal', 'gitModal', 'shareModal', 'submitModal', 'projectMenuDrawer', 'pdfViewerSection'].forEach(m => {
  console.log(`\n=================== ${m} ===================`);
  console.log(JSON.stringify(extractModal(m), null, 2));
});
