import { fileURLToPath } from "node:url";

// Shared locations for the harness tests (ADR 0004, project `harness`).
export const PACKAGE_DIR = fileURLToPath(new URL("../../", import.meta.url));
export const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
