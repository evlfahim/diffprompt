const path = require('path');
const { runTests } = require('@vscode/test-electron');
(async () => {
  try {
    await runTests({
      extensionDevelopmentPath: path.resolve(__dirname, '..'),
      extensionTestsPath: path.resolve(__dirname, 'smoke-test-suite.js'),
      launchArgs: ['--disable-extensions', '--disable-gpu', '--no-sandbox'],
    });
  } catch (err) {
    console.error('SMOKE TEST FAILED', err);
    process.exit(1);
  }
})();
