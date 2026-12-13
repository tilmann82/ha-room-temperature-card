import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TAG_PATTERN = /^v(\d+\.\d+\.\d+)$/;

export function verifyReleaseTag(tag, { repoRoot }) {
  const match = TAG_PATTERN.exec(tag);
  if (!match) {
    throw new Error(`Invalid tag ${JSON.stringify(tag)}: expected v<major.minor.patch>`);
  }
  const version = match[1];

  const packagePath = join(repoRoot, "package.json");
  if (!existsSync(packagePath)) {
    throw new Error("package.json not found");
  }
  let packageVersion;
  try {
    packageVersion = JSON.parse(readFileSync(packagePath, "utf8")).version;
  } catch {
    throw new Error("package.json contains invalid JSON");
  }
  if (typeof packageVersion !== "string") {
    throw new Error("package.json has no version field");
  }
  if (packageVersion !== version) {
    throw new Error(`Version mismatch: tag has ${version}, package.json has ${packageVersion}`);
  }
  return { version };
}

function main(argv) {
  const args = argv.slice(2);
  const rootIndex = args.indexOf("--repo-root");
  let repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (rootIndex !== -1) {
    repoRoot = resolve(args[rootIndex + 1] ?? "");
    args.splice(rootIndex, 2);
  }
  try {
    const { version } = verifyReleaseTag(args[0] ?? "", { repoRoot });
    process.stdout.write(`version=${version}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv);
}
