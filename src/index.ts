import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { startHttp } from "./http.js";
import { QuotaTracker } from "./quota.js";
import { createServer } from "./server.js";
import { Store } from "./store.js";

const config = loadConfig();
const store = new Store(config.dataDir, config.encKey);
// The six slots this deployment manages. Credentials are added later through the OAuth flow.
for (const alias of ["yt-1", "yt-2", "yt-3"]) store.declareAccount(alias, "youtube");
for (const alias of ["ig-1", "ig-2", "ig-3"]) store.declareAccount(alias, "instagram");
const deps = { store, quota: new QuotaTracker(store) };

if (process.argv.includes("--stdio")) {
  await createServer(deps).connect(new StdioServerTransport());
} else {
  await startHttp(deps, { port: config.port, authToken: config.authToken });
  console.error(`creator-mcp listening on :${config.port}`);
}
