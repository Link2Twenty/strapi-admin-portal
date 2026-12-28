// Installs the library the way a user gets it from npm: built, packed and without its own
// node_modules. Linking the folder could load a second copy of React, and hide missing files.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const playground = fileURLToPath(new URL("..", import.meta.url));
const library = path.dirname(path.resolve(playground));
const output = path.join(playground, ".tmp", "library");

const npm = (cwd, ...args) =>
  execFileSync("npm", args, {
    cwd,
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
    shell: process.platform === "win32"
  });

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

npm(library, "run", "build");
const [{ filename }] = JSON.parse(
  npm(library, "pack", "--json", "--pack-destination", output)
);

// Without this npm keeps the installed copy if the version is the same
rmSync(path.join(playground, "node_modules", "strapi-admin-portal"), {
  recursive: true,
  force: true
});
npm(
  playground,
  "install",
  "--no-save",
  "--no-audit",
  "--no-fund",
  path.join(output, filename)
);

console.log(`Installed ${filename} in the playground`);
