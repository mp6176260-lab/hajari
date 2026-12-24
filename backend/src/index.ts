import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { disconnectDatabase } from "./lib/prisma.js";

const app = createApp();

const server = app.listen(env.port, "0.0.0.0", () => {
  console.log(`Hajri API listening on port ${env.port} (${env.nodeEnv})`);
  console.log(`Allowed CORS origins: ${env.corsOrigins.join(", ")}`);
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down gracefully...`);
  server.close(() => {
    void disconnectDatabase().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
