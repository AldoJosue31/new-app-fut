import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const SOURCE_DIR = path.join(process.cwd(), "node_modules", "onnxruntime-web", "dist");
const TARGET_DIR = path.join(process.cwd(), "public", "ort");
const REQUIRED_FILES = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
];

if (!existsSync(SOURCE_DIR)) {
  throw new Error(`onnxruntime-web dist directory not found: ${SOURCE_DIR}`);
}

mkdirSync(TARGET_DIR, { recursive: true });

for (const fileName of REQUIRED_FILES) {
  const src = path.join(SOURCE_DIR, fileName);
  const dst = path.join(TARGET_DIR, fileName);
  if (!existsSync(src)) {
    throw new Error(`Required ONNX Runtime Web asset missing: ${src}`);
  }
  const srcStat = statSync(src);
  const needsCopy = !existsSync(dst) || statSync(dst).size !== srcStat.size;
  if (needsCopy) {
    copyFileSync(src, dst);
  }
}
