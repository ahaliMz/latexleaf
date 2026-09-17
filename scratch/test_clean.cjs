const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');

const checks = [
  { name: 'Fake Underfull hbox card removed', pass: !html.includes('Underfull') && !html.includes('issue1Card') },
  { name: 'Fake Kitaev citation card removed', pass: !html.includes('Kitaev2003unmatched') && !html.includes('issue2Card') },
  { name: 'sub-header-bar removed', pass: !html.includes('sub-header-bar') },
  { name: 'editor-snippets-strip removed', pass: !html.includes('editor-snippets-strip') },
  { name: 'doc-stats-compact removed', pass: !html.includes('doc-stats-compact') },
  { name: 'Logs drawer is collapsed by default', pass: html.includes('id="olLogsDrawer"') && html.includes('collapsed') },
  { name: 'Toggle Logs button exists in topbar', pass: html.includes('id="toggleLogsBtn"') },
  { name: 'Layout switcher in topbar', pass: html.includes('layout-icons-cluster') },
  { name: 'Close Logs drawer button exists', pass: html.includes('id="closeLogsDrawerBtn"') }
];

console.log(JSON.stringify(checks, null, 2));
const allPass = checks.every(c => c.pass);
console.log('All tests passed:', allPass);
process.exit(allPass ? 0 : 1);
