const esbuild = require("esbuild");

const isProduction = process.argv.includes("--production");

const args = process.argv.slice(2);
const watch = args.includes("--watch");

const buildOptions = {
  entryPoints: ["src/extension.ts"],
  bundle: true,
  external: ["vscode", "better-sqlite3"],
  platform: "node",
  outfile: "out/extension.js",
  format: "cjs",
  sourcemap: !isProduction,
  minify: isProduction,
};

async function runBuild() {
  const ctx = await esbuild.context(buildOptions);
  if (watch) {
    await ctx.watch();
    console.log("Watching for changes...");
  } else {
    await ctx.rebuild();
    await ctx.dispose();
    console.log("Build complete.");
  }
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
