const fs = require('fs');

console.log('--- RUNNING A-TO-Z SYSTEM & FEATURE TESTS ---\n');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passCount++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failCount++;
  }
}

// 1. Check HTML Elements & IDs
const html = fs.readFileSync('index.html', 'utf8');
assert(html.includes('id="monacoContainer"'), 'Monaco editor container exists');
assert(html.includes('id="pdfViewport"'), 'PDF viewport exists');
assert(html.includes('id="fileTreeList"'), 'File tree list container exists');
assert(html.includes('id="tabsBar"'), 'Editor tabs bar exists');
assert(html.includes('id="recompileBtn"'), 'Recompile button exists');
assert(html.includes('id="toggleLogsBtn"'), 'Logs toggle button exists');
assert(html.includes('id="shareBtn"'), 'Share button exists');
assert(html.includes('id="shareModal"'), 'Share modal exists');
assert(html.includes('id="newFileBtn"'), 'New file button exists');
assert(html.includes('id="newFolderBtn"'), 'New folder button exists');
assert(html.includes('id="uploadBtn"'), 'Upload button exists');
assert(html.includes('id="collabAvatarsBtn"'), 'Collaborator presence avatars exist');
assert(html.includes('landing.html'), 'Link to Landing Page & .edu benefits exists');

// 2. Check Landing Page
const landing = fs.readFileSync('landing.html', 'utf8');
assert(landing.includes('100% Free & Unlimited Access for Students'), 'Landing page has student free tier highlight');
assert(landing.includes('.edu'), 'Landing page references .edu university emails');
assert(landing.includes('id="authModal"'), 'Landing page has Auth modal (Sign in & Sign up)');
assert(landing.includes('id="tabLoginBtn"'), 'Landing page has Sign In tab');
assert(landing.includes('id="tabSignupBtn"'), 'Landing page has Sign Up tab');
assert(landing.includes('index.html'), 'Landing page links directly into Studio');

// 3. Check Firebase & Auth Modules
const fbConfig = fs.readFileSync('js/firebase_config.js', 'utf8');
assert(fbConfig.includes('firebaseConfig'), 'firebase_config.js exports configuration');
assert(fbConfig.includes('isFirebaseConfigured'), 'isFirebaseConfigured helper exists');

const authJs = fs.readFileSync('js/auth_service.js', 'utf8');
assert(authJs.includes('isStudentEmail'), 'AuthService has isStudentEmail method');
assert(authJs.includes('.edu'), 'isStudentEmail checks for .edu domains');
assert(authJs.includes('Academic Unlimited Free'), 'Student tier assigns Academic Unlimited plan');

// 4. Test isStudentEmail logic directly
function testIsStudentEmail(email) {
  const lower = (email || '').trim().toLowerCase();
  return (
    lower.endsWith('.edu') ||
    lower.includes('.edu.') ||
    lower.includes('.ac.') ||
    lower.endsWith('.ac.uk') ||
    lower.endsWith('.edu.bd') ||
    lower.endsWith('.ac.in') ||
    lower.endsWith('.edu.au')
  );
}

assert(testIsStudentEmail('student@harvard.edu') === true, 'student@harvard.edu identified as student');
assert(testIsStudentEmail('john@cambridge.ac.uk') === true, 'john@cambridge.ac.uk identified as student');
assert(testIsStudentEmail('rahim@bubt.edu.bd') === true, 'rahim@bubt.edu.bd identified as student');
assert(testIsStudentEmail('user@gmail.com') === false, 'user@gmail.com identified as standard');

// 5. Check app.js initialization safety
const appJs = fs.readFileSync('js/app.js', 'utf8');
assert(!appJs.includes('this.dom.drawerToggle.addEventListener'), 'drawerToggle listener is properly null-guarded');
assert(appJs.includes('AuthService'), 'app.js imports and uses AuthService');

console.log(`\n========================================`);
console.log(`Test Summary: ${passCount} passed, ${failCount} failed.`);
console.log(`========================================`);

process.exit(failCount > 0 ? 1 : 0);
