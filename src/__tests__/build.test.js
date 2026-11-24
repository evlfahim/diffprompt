const fs = require('fs');
const path = require('path');

describe('DiffPrompt build output', () => {
  it('should have compiled extension.js', () => {
    const extPath = path.join(__dirname, '..', '..', 'out', 'extension.js');
    expect(fs.existsSync(extPath)).toBe(true);
    const content = fs.readFileSync(extPath, 'utf-8');
    expect(content.length).toBeGreaterThan(100);
    expect(content).toContain('activate');
    expect(content).toContain('deactivate');
  });

  it('should have a source map', () => {
    const mapPath = path.join(__dirname, '..', '..', 'out', 'extension.js.map');
    expect(fs.existsSync(mapPath)).toBe(true);
  });

  it('package.json should be valid JSON', () => {
    const pkgPath = path.join(__dirname, '..', '..', 'package.json');
    const content = fs.readFileSync(pkgPath, 'utf-8');
    expect(() => JSON.parse(content)).not.toThrow();
    const pkg = JSON.parse(content);
    expect(pkg.name).toBe('diffprompt');
    expect(pkg.main).toBe('./out/extension.js');
    expect(pkg.scripts.compile).toBeDefined();
  });

  it('should have TypeScript config', () => {
    const tsConfigPath = path.join(__dirname, '..', '..', 'tsconfig.json');
    const content = fs.readFileSync(tsConfigPath, 'utf-8');
    expect(() => JSON.parse(content)).not.toThrow();
  });

  it('should have esbuild config', () => {
    const esbuildPath = path.join(__dirname, '..', '..', 'esbuild.js');
    expect(fs.existsSync(esbuildPath)).toBe(true);
  });
});
