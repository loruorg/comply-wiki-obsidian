import { build } from "esbuild";

await build({
  absWorkingDir: new URL("..", import.meta.url).pathname,
  entryPoints: ["src/main.ts"],
  outfile: "main.js",
  bundle: true,
  format: "cjs",
  target: ["es2022", "ios15.6"],
  external: ["obsidian"],
  minify: true,
  banner: {
    js: "/* THIS IS A GENERATED FILE BY ESBUILD. Source: https://github.com/loruorg/comply-wiki-obsidian */",
  },
});
