const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const jsApp = fs.readFileSync('js/app.js', 'utf8');
const jsFM = fs.readFileSync('js/file_manager.js', 'utf8');
const jsEditor = fs.readFileSync('js/editor_monaco.js', 'utf8');
const jsPDF = fs.readFileSync('js/pdf_viewer.js', 'utf8');
const jsCompiler = fs.readFileSync('js/compiler_client.js', 'utf8');
const allJs = jsApp + '\n' + jsFM + '\n' + jsEditor + '\n' + jsPDF + '\n' + jsCompiler;
console.log('=== AUDIT REPORT ===\n');

// 1. Check all modals
const modalRegex = /class="[^"]*modal-overlay[^"]*"[^>]*id="([^"]+)"/g;
let match;
const modals = [];
while ((match = modalRegex.exec(html)) !== null) {
  modals.push(match[1]);
}
console.log('1. Modals detected (' + modals.length + '):', modals);
modals.forEach(m => {
  const inApp = jsApp.includes(m);
  const hasClose = jsApp.includes(m) && (jsApp.includes(`id="close`) || jsApp.includes(`close`));
  console.log(`   Modal: ${m} -> handled in app.js? ${inApp}`);
});

// 2. Check drawer & popovers
const popovers = ['projectMenuDrawer', 'notificationsPopover', 'profilePopover', 'collabPopover', 'recompileMenu'];
console.log('\n2. Popovers & Drawers:');
popovers.forEach(p => {
  console.log(`   ${p} -> in HTML? ${html.includes(p)} | in JS? ${jsApp.includes(p)}`);
});

// 3. Check Settings modal inputs
console.log('\n3. Settings modal inputs:');
const settingsInputs = [
  'settingsTheme', 'settingsEditorTheme', 'settingsFontSize', 'settingsFontFamily',
  'settingsKeybinding', 'settingsTabSize', 'settingsLineNumbers', 'settingsWordWrap',
  'settingsAutoSave', 'settingsAutoCompile', 'settingsPdfEngine'
];
settingsInputs.forEach(s => {
  console.log(`   ${s} -> in HTML? ${html.includes(s)} | in JS? ${allJs.includes(s)}`);
});

// 4. Check PDF toolbar buttons
console.log('\n4. PDF Toolbar Controls:');
const pdfControls = [
  'pdfZoomOutBtn', 'pdfZoomInBtn', 'pdfZoomSelect', 'pdfPrevBtn', 'pdfNextBtn',
  'pdfPageInput', 'pdfFitBtn', 'pdfTwoPageBtn', 'pdfRotateBtn', 'pdfDownloadBtn',
  'pdfPrintBtn', 'pdfLogsToggleBtn', 'recompileBtn', 'recompileCaret'
];
pdfControls.forEach(c => {
  console.log(`   ${c} -> in HTML? ${html.includes(c)} | in JS? ${allJs.includes(c)}`);
});

// 5. Check Project Menu items
console.log('\n5. Project Menu items:');
const menuItems = [
  'menuBackProjects', 'menuDownloadPdf', 'menuDownloadZip', 'menuWordCount',
  'menuSettings', 'menuShortcuts', 'menuClearCache', 'menuShare', 'menuSubmit'
];
menuItems.forEach(mi => {
  console.log(`   ${mi} -> in HTML? ${html.includes(mi)} | in JS? ${allJs.includes(mi)}`);
});

// 6. Check Share modal controls
console.log('\n6. Share modal controls:');
const shareControls = [
  'shareRoleSelect', 'copyShareLinkBtn', 'inviteCollabBtn', 'inviteEmailInput', 'closeShareModalBtn'
];
shareControls.forEach(sc => {
  console.log(`   ${sc} -> in HTML? ${html.includes(sc)} | in JS? ${allJs.includes(sc)}`);
});

// 7. Check History modal controls
console.log('\n7. History modal controls:');
const histControls = [
  'closeHistoryModalBtn', 'createCheckpointBtn', 'historyList', 'historyDiffView', 'restoreHistoryBtn'
];
histControls.forEach(hc => {
  console.log(`   ${hc} -> in HTML? ${html.includes(hc)} | in JS? ${allJs.includes(hc)}`);
});

// 8. Check Review modal controls
console.log('\n8. Review modal controls:');
const reviewControls = [
  'closeReviewModalBtn', 'postReviewCommentBtn', 'reviewCommentsList', 'reviewTextInput'
];
reviewControls.forEach(rc => {
  console.log(`   ${rc} -> in HTML? ${html.includes(rc)} | in JS? ${allJs.includes(rc)}`);
});

// 9. Check Git modal controls
console.log('\n9. Git modal controls:');
const gitControls = [
  'closeGitModalBtn', 'commitMessageInput', 'commitBtn', 'gitPushBtn', 'gitPullBtn', 'gitDiffContainer'
];
gitControls.forEach(gc => {
  console.log(`   ${gc} -> in HTML? ${html.includes(gc)} | in JS? ${allJs.includes(gc)}`);
});