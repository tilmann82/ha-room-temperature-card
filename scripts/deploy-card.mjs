// Kopiert die gebauten Dateien der Karte (dist/*.js der Repo-Wurzel) in die lokale HA-Testinstanz.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "dev/homeassistant/config/www/cards");
const dist = join(root, "dist");

mkdirSync(target, { recursive: true });
for (const file of readdirSync(dist).filter((f) => f.endsWith(".js"))) {
  copyFileSync(join(dist, file), join(target, file));
  console.log(`→ ${join("dev/homeassistant/config/www/cards", file)}`);
}
