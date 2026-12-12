// Generates docs/openapi.json from @vanta/contracts.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOpenApiSpec } from "../packages/contracts/src/openapi.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "docs", "openapi.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(buildOpenApiSpec(), null, 2) + "\n", "utf8");
console.log("Generated", outPath);
