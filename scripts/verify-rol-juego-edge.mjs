import { readFile } from "node:fs/promises";
import path from "node:path";

const [imagePath, rawContext] = process.argv.slice(2);
if (!imagePath || !rawContext) {
  console.error(
    "Uso: node scripts/verify-rol-juego-edge.mjs <imagen|--smoke> <scanContext JSON o base64:... con tournamentId o divisionId>",
  );
  process.exit(2);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const authKey = process.env.EDGE_VERIFY_ACCESS_TOKEN;
if (!supabaseUrl || !apiKey?.startsWith("sb_publishable_") || !authKey || authKey.split(".").length !== 3) {
  throw new Error("Se requieren URL, clave publicable y sesión efímera de usuario.");
}

const smokePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const extension = imagePath === "--smoke" ? ".png" : path.extname(imagePath).toLowerCase();
const mimeType = extension === ".png"
  ? "image/png"
  : extension === ".webp"
  ? "image/webp"
  : "image/jpeg";
const image = imagePath === "--smoke" ? smokePng : await readFile(imagePath);
const formData = new FormData();
formData.append(
  "image",
  new Blob([image], { type: mimeType }),
  imagePath === "--smoke" ? "smoke.png" : path.basename(imagePath),
);
formData.append("mimeType", mimeType);
const contextText = rawContext.startsWith("base64:")
  ? Buffer.from(rawContext.slice(7), "base64").toString("utf8")
  : rawContext;
formData.append("scanContext", JSON.stringify(JSON.parse(contextText)));

const response = await fetch(
  `${supabaseUrl}/functions/v1/procesar-rol-juego`,
  {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${authKey}`,
    },
    body: formData,
  },
);
const responseText = await response.text();
let body;
try {
  body = JSON.parse(responseText);
} catch {
  body = { raw: responseText.slice(0, 500) };
}

console.log(JSON.stringify({
  status: response.status,
  requestId: response.headers.get("x-request-id") || body?.requestId || "",
  code: body?.code || "",
  hasScan: Boolean(body?.scan),
}, null, 2));
if (!response.ok) process.exitCode = 1;
