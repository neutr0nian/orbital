import { readdir, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const roots = [
  "apps/web/src",
  "apps/api/src",
  "apps/collab/src",
  "packages/shared/src",
  "packages/db/src",
];
const issues = [];
let checked = 0;
async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      await scan(path);
      continue;
    }
    if (!/\.(tsx?|css)$/.test(path) || /\.(test|integration)\.tsx?$/.test(path))
      continue;
    checked++;
    const source = await readFile(path, "utf8");
    if (/!important\b/.test(source))
      issues.push(`${path}: avoid CSS important overrides`);
    if (/:\s*any\b|\bas\s+any\b/.test(source))
      issues.push(`${path}: explicit any bypasses the type contract`);
    const imports = source.matchAll(/(?:from\s*|import\s*)["']([^"']+)["']/g);
    for (const [, specifier] of imports) {
      const target = specifier.startsWith(".")
        ? relative(process.cwd(), resolve(directory, specifier))
        : specifier;
      if (
        path.startsWith("apps/web/") &&
        /(?:@teamspace\/db|apps\/(?:api|collab))/.test(target)
      )
        issues.push(
          `${path}: browser code cannot import server/database modules`,
        );
      if (path.startsWith("packages/") && /(?:@\/|apps\/)/.test(target))
        issues.push(`${path}: packages cannot depend on application internals`);
      if (path.startsWith("apps/api/") && /(?:@\/|apps\/web)/.test(target))
        issues.push(`${path}: API cannot depend on browser internals`);
    }
  }
}
for (const root of roots) await scan(root);
if (issues.length) {
  console.error(issues.join("\n"));
  process.exitCode = 1;
} else
  console.log(
    `Architecture checks passed for ${checked} production source files.`,
  );
