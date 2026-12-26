import path from "node:path";

export const config = {
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  },
  get dataDir() {
    return path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "./data");
  },
  get adminPassword() {
    return process.env.ADMIN_PASSWORD || "";
  },
  get aiModel() {
    return process.env.AI_MODEL || "claude-fable-5-2";
  },
  get aiEffort() {
    const e = process.env.AI_EFFORT || "high";
    return (["low", "medium", "high", "xhigh", "max"].includes(e) ? e : "high") as
      | "low"
      | "medium"
      | "high"
      | "xhigh"
      | "max";
  },
  get hasAiKey() {
    return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  },
  get meliAppId() {
    return process.env.MELI_APP_ID || "";
  },
  get meliClientSecret() {
    return process.env.MELI_CLIENT_SECRET || "";
  },
};
