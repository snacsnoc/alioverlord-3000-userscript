const { execSync } = require('child_process');
const path = require('path');

const tests = [
  'test-core-functions.js',
  'test-selectors.js',
  'test-bundle-detection.js',
  'test-total-price.js',
  'test-ad-detection.js',
  'test-robustness.js',
  'test-same-tab-links.js',
  'test-same-tab.js',
];

let totalPassed = 0;
let totalFailed = 0;

  console.log('TEST AliOverlord 3000 - Test Suite\n');
console.log('=' .repeat(50));

for (const testFile of tests) {
  const testPath = path.join(__dirname, testFile);
  console.log(`\nFILE ${testFile}`);
  console.log('-'.repeat(50));
  
  try {
    const output = execSync(`node ${testPath}`, { 
      encoding: 'utf8',
      cwd: path.join(__dirname, '..'),
      timeout: 10000
    });
    console.log(output);
    
    // Count results from output
    const match = output.match(/(\d+) passed.*?(\d+) failed/);
    if (match) {
      totalPassed += parseInt(match[1]);
      totalFailed += parseInt(match[2]);
    }
  } catch (e) {
    // Test file exited with non-zero (some failures)
    if (e.stdout) {
      console.log(e.stdout);
      const match = e.stdout.match(/(\d+) passed.*?(\d+) failed/);
      if (match) {
        totalPassed += parseInt(match[1]);
        totalFailed += parseInt(match[2]);
      }
    }
    if (e.stderr) {
      console.error(e.stderr);
    }
  }
}

console.log('\n' + '='.repeat(50));
console.log(`\nSTATS TOTAL: ${totalPassed} passed, ${totalFailed} failed`);

if (totalFailed > 0) {
  console.log('\nFAIL Some tests failed');
  process.exit(1);
} else {
  console.log('\nPASS All tests passed!');
}
