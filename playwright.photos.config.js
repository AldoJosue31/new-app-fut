import { defineConfig } from "@playwright/test";
import base from "./playwright.config.js";

const origin = "http://127.0.0.1:54379";
if (process.env.NEXT_PUBLIC_SUPABASE_URL !== origin || process.env.E2E_BASE_URL)
  throw Error("Photo tests require the isolated loopback build");

export default defineConfig({
  ...base, testDir: "./tests", testMatch: "photos.browser.spec.js",
  workers: 1, retries: 0, reporter: "list",
  use: { baseURL: "http://127.0.0.1:4197", serviceWorkers: "block" },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 4197",
    url: "http://127.0.0.1:4197/login",
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: origin,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
      SUPABASE_SECRET_KEY: "sb_secret_synthetic",
      PLAYER_PHOTO_MODE: "recovery",
    },
  },
});
