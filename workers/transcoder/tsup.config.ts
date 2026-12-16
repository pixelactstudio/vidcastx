import { defineConfig } from "tsup";

/**
 * One self-contained file: `node dist/index.js` needs no `node_modules`.
 *
 * The `@vidcastx/*` workspace packages export raw `.ts` (extensionless imports), which Node cannot
 * load, so they are bundled in, and so is every dependency (`noExternal`). tsup would otherwise leave
 * the packages listed in package.json external.
 */
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs"],
  platform: "node",
  target: "node22",
  clean: true,
  noExternal: [/.*/],
});
