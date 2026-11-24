const assert = require('assert');
module.exports.run = async function () {
  const vscode = require('vscode');
  const ext = vscode.extensions.getExtension('diffprompt.diffprompt') || vscode.extensions.getExtension('diffprompt.DiffPrompt');
  assert.ok(ext, 'extension not found');
  await ext.activate();
  assert.strictEqual(ext.isActive, true, 'extension did not activate');
  const commands = await vscode.commands.getCommands(true);
  for (const c of ['diffprompt.helloWorld','diffprompt.generatePrompt','diffprompt.applySuggestion','diffprompt.showHistory','diffprompt.exportHistory','diffprompt.importHistory','diffprompt.semanticDiff','diffprompt.runPrompt']) {
    assert.ok(commands.includes(c), 'missing command ' + c);
  }
  console.log('SMOKE TEST PASSED');
};
