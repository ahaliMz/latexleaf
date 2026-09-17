const fs = require('fs');
const js = fs.readFileSync('js/app.js', 'utf8');

const lines = js.split('\n');
lines.forEach((line, idx) => {
  if (line.includes('.addEventListener(')) {
    // check if it uses optional chaining ?. or if it is direct
    if (!line.includes('?.addEventListener')) {
      console.log(`Line ${idx + 1}: ${line.trim()}`);
    }
  }
});
