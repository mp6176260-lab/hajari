import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { env } from "./config/env.js";
import { CSRF_HEADER_NAME } from "./lib/auth.js";
import { csrfGuard } from "./middleware/auth.js";
import { AppError, errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { assignmentsRouter } from "./routes/assignments.js";
import { attendanceRouter } from "./routes/attendance.js";
import { authRouter } from "./routes/auth.js";
import { adminRouter, dashboardRouter, reportsRouter } from "./routes/dashboard.js";
import { healthRouter } from "./routes/health.js";
import { locationsRouter } from "./routes/locations.js";
import { meRouter } from "./routes/me.js";
import { advancesRouter, paymentsRouter, transactionsRouter } from "./routes/money.js";
import { workersRouter } from "./routes/workers.js";

export function createApp() {
  const app = express();

  // Required behind Render / reverse proxies so rate limiting & secure cookies use the real HTTPS client IP.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, "");
        if (env.corsOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, `Origin ${origin} is not allowed by CORS.`, "CORS_BLOCKED"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", CSRF_HEADER_NAME, "X-Admin-Cleanup-Key"],
    }),
  );

  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(csrfGuard);

  app.use("/health", healthRouter);

  // Defense-in-depth rate limit for all API routes (health checks stay unthrottled).
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Please wait a moment and try again.", code: "RATE_LIMITED" },
  });
  app.use("/api", apiLimiter);

  app.use("/api/auth", authRouter);
  app.use("/api/me", meRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/workers", workersRouter);
  app.use("/api/attendance", attendanceRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/advances", advancesRouter);
  app.use("/api/transactions", transactionsRouter);
  app.use("/api/locations", locationsRouter);
  app.use("/api/assignments", assignmentsRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
