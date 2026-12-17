import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated at install/build time (scripts/vendor.mjs, scripts/build-sw.mjs): third-party files, not our code.
    "public/vendor/**",
    "public/sw.js",
    // The Windows app's offline Tools bundle and its export (scripts/desktop-tools.mjs): built output.
    ".next-*/**",
    ".desktop-tools/**",
  ]),
]);

export default eslintConfig;
