import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache needed: every route is dynamic.
export default defineCloudflareConfig({});
