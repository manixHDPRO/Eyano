import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const html = fs.readFileSync(path.join(root, "frontend/index.html"), "utf8");
const match = html.match(/<script>\s*([\s\S]*?)\s*<\/script>/);
if (!match) throw new Error("inline script not found");
const scriptBody = match[1];
const hash = crypto.createHash("sha256").update(scriptBody, "utf8").digest("base64");
console.log(`sha256-${hash}`);