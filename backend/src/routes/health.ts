import { Router } from "express";
import { checkDatabaseHealth } from "../lib/prisma.js";

export const healthRouter = Router();

// Lightweight liveness check for Render (responds immediately without blocking on DB cold start).
healthRouter.get("/", (_req, res) => {
  res.json({
    status: "ok",
    service: "hajri-backend",
    timestamp: new Date().toISOString(),
  });
});

// Readiness check that verifies Neon PostgreSQL connectivity with retries.
healthRouter.get("/db", async (_req, res) => {
  const db = await checkDatabaseHealth(2);
  res.status(db.ok ? 200 : 503).json({
    status: db.ok ? "ok" : "unavailable",
    database: db.ok ? "connected" : "disconnected",
    latencyMs: db.latencyMs,
  });
});
