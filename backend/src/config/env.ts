import "dotenv/config";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => v === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters long"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGIN: z.string().default("http://localhost:8080,http://localhost:5173"),
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  COOKIE_SECURE: booleanString,
  COOKIE_DOMAIN: z.string().optional(),
  ADMIN_CLEANUP_KEY: z.string().optional(),
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z.enum(["true", "false"]).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM_NAME: z.string().default("Digital Hajari Card"),
  SMTP_FROM_EMAIL: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid backend environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

const data = parsed.data;
const isProduction = data.NODE_ENV === "production";
const cookieSecure = data.COOKIE_SAMESITE === "none" ? true : (data.COOKIE_SECURE || isProduction);

export const env = {
  nodeEnv: data.NODE_ENV,
  isProduction,
  port: data.PORT,
  databaseUrl: data.DATABASE_URL,
  directUrl: data.DIRECT_URL || data.DATABASE_URL,
  jwtSecret: data.JWT_SECRET,
  jwtExpiresIn: data.JWT_EXPIRES_IN,
  corsOrigins: data.CORS_ORIGIN.split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  cookieSameSite: data.COOKIE_SAMESITE,
  cookieSecure,
  cookieDomain: data.COOKIE_DOMAIN?.trim() || undefined,
  adminCleanupKey: data.ADMIN_CLEANUP_KEY?.trim() || undefined,
  smtp: {
    host: data.SMTP_HOST.trim() || "smtp.gmail.com",
    port: data.SMTP_PORT,
    secure:
      data.SMTP_SECURE !== undefined ? data.SMTP_SECURE === "true" : data.SMTP_PORT === 465,
    user: data.SMTP_USER?.trim() || "",
    // Gmail App Passwords are often copied with spaces ("xxxx xxxx xxxx xxxx").
    pass: data.SMTP_PASS?.replace(/\s+/g, "") || "",
    fromName: data.SMTP_FROM_NAME.trim() || "Digital Hajari Card",
    fromEmail: data.SMTP_FROM_EMAIL?.trim() || data.SMTP_USER?.trim() || "",
  },
};
