/**
 * LOCAL-ONLY IN-MEMORY DEMO PREVIEW SERVER (NOT included in production builds / dist).
 *
 * Refuses to run when NODE_ENV=production. Use ONLY for visual testing before connecting
 * a real Neon PostgreSQL database via backend/.env and `npm run dev`.
 *
 * Demo credentials:
 *   Contractor: abcd@gmail.com / 12345
 *   Worker:     viru / 7265957360
 */
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  USERNAME_PATTERN,
  computeBalance,
  computeWageAmount,
  normalizeUsername,
  roundMoney,
} from "./lib/domain.js";

if (process.env["NODE_ENV"] === "production") {
  console.error("Refusing to start dev-preview server in production.");
  process.exit(1);
}

const PORT = Number(process.env["PORT"] || 4000);
const JWT_SECRET = crypto.randomBytes(32).toString("hex");
const SESSION_COOKIE = "hajri_session";
const CSRF_COOKIE = "hajri_csrf";
const CSRF_HEADER = "x-csrf-token";
const TXN_PAGE_SIZE = 20;

type Role = "CONTRACTOR" | "WORKER";
type Status = "PRESENT" | "HALF_DAY" | "ABSENT";
type TxnType = "PAYMENT" | "ADVANCE" | "BONUS" | "DEDUCTION";

interface MemUser {
  id: string;
  role: Role;
  email: string | null;
  username: string | null;
  passwordHash: string;
  full_name: string;
  business_name: string;
  phone: string | null;
  created_at: string;
}

interface MemWorker {
  id: string;
  contractor_id: string;
  user_id: string | null;
  username: string;
  full_name: string;
  phone: string | null;
  daily_wage: number;
  opening_balance: number;
  carried_balance: number;
  is_active: boolean;
  joined_on: string;
  created_at: string;
}

interface MemLocation {
  id: string;
  contractor_id: string;
  name: string;
  address: string | null;
  is_active: boolean;
  created_at: string;
}

interface MemAttendance {
  id: string;
  contractor_id: string;
  worker_id: string;
  location_id: string | null;
  work_date: string;
  status: Status;
  daily_wage: number;
  wage_amount: number;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface MemTxn {
  id: string;
  contractor_id: string;
  worker_id: string;
  type: TxnType;
  amount: number;
  txn_date: string;
  note: string | null;
  created_at: string;
  source: "payment" | "advance";
}

interface MemAssignment {
  id: string;
  contractor_id: string;
  worker_id: string;
  location_id: string;
  start_date: string;
  end_date: string | null;
  note: string | null;
  created_at: string;
}

const users = new Map<string, MemUser>();
const workers = new Map<string, MemWorker>();
const locations = new Map<string, MemLocation>();
const attendance = new Map<string, MemAttendance>();
const transactions = new Map<string, MemTxn>();
const assignments = new Map<string, MemAssignment>();

const nowIso = () => new Date().toISOString();
const dayAgoISO = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

async function seedMemory() {
  const [contractorHash, workerHash] = await Promise.all([
    bcrypt.hash("12345", 10),
    bcrypt.hash("7265957360", 10),
  ]);

  const contractor: MemUser = {
    id: crypto.randomUUID(),
    role: "CONTRACTOR",
    email: "abcd@gmail.com",
    username: null,
    passwordHash: contractorHash,
    full_name: "Demo Contractor",
    business_name: "Hajri Demo Builders",
    phone: "9876543210",
    created_at: nowIso(),
  };
  users.set(contractor.id, contractor);

  const siteA: MemLocation = {
    id: crypto.randomUUID(),
    contractor_id: contractor.id,
    name: "City Center Site",
    address: "Plot 12, Ring Road",
    is_active: true,
    created_at: nowIso(),
  };
  const siteB: MemLocation = {
    id: crypto.randomUUID(),
    contractor_id: contractor.id,
    name: "Metro Plaza Block B",
    address: "Station Road",
    is_active: true,
    created_at: nowIso(),
  };
  locations.set(siteA.id, siteA);
  locations.set(siteB.id, siteB);

  const viruUser: MemUser = {
    id: crypto.randomUUID(),
    role: "WORKER",
    email: null,
    username: "viru",
    passwordHash: workerHash,
    full_name: "Viru Sharma",
    business_name: "",
    phone: "7265957360",
    created_at: nowIso(),
  };
  users.set(viruUser.id, viruUser);

  const viru: MemWorker = {
    id: crypto.randomUUID(),
    contractor_id: contractor.id,
    user_id: viruUser.id,
    username: "viru",
    full_name: "Viru Sharma",
    phone: "7265957360",
    daily_wage: 650,
    opening_balance: 1000,
    carried_balance: 0,
    is_active: true,
    joined_on: dayAgoISO(45),
    created_at: nowIso(),
  };
  workers.set(viru.id, viru);

  const rameshUser: MemUser = {
    id: crypto.randomUUID(),
    role: "WORKER",
    email: null,
    username: "ramesh",
    passwordHash: workerHash,
    full_name: "Ramesh Patel",
    business_name: "",
    phone: "9988776655",
    created_at: nowIso(),
  };
  users.set(rameshUser.id, rameshUser);

  const ramesh: MemWorker = {
    id: crypto.randomUUID(),
    contractor_id: contractor.id,
    user_id: rameshUser.id,
    username: "ramesh",
    full_name: "Ramesh Patel",
    phone: "9988776655",
    daily_wage: 700,
    opening_balance: 500,
    carried_balance: 0,
    is_active: true,
    joined_on: dayAgoISO(60),
    created_at: nowIso(),
  };
  workers.set(ramesh.id, ramesh);

  const asgList: MemAssignment[] = [
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      location_id: siteB.id,
      start_date: dayAgoISO(40),
      end_date: dayAgoISO(15),
      note: "Foundation work",
      created_at: nowIso(),
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      location_id: siteA.id,
      start_date: dayAgoISO(14),
      end_date: null,
      note: "Main plastering work",
      created_at: nowIso(),
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: ramesh.id,
      location_id: siteB.id,
      start_date: dayAgoISO(30),
      end_date: null,
      note: "Electrical conduit work",
      created_at: nowIso(),
    },
  ];
  for (const a of asgList) assignments.set(a.id, a);

  const statuses: Status[] = [
    "PRESENT",
    "PRESENT",
    "HALF_DAY",
    "PRESENT",
    "ABSENT",
    "PRESENT",
    "PRESENT",
    "PRESENT",
    "HALF_DAY",
    "PRESENT",
  ];
  for (let i = 0; i < statuses.length; i++) {
    const workDate = dayAgoISO(i);
    const vStatus = statuses[i]!;
    const vAtt: MemAttendance = {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      location_id: siteA.id,
      work_date: workDate,
      status: vStatus,
      daily_wage: 650,
      wage_amount: computeWageAmount(vStatus, 650),
      note: vStatus === "HALF_DAY" ? "Left early" : null,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    attendance.set(vAtt.id, vAtt);

    const rStatus: Status = i === 2 ? "ABSENT" : "PRESENT";
    const rAtt: MemAttendance = {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: ramesh.id,
      location_id: siteB.id,
      work_date: workDate,
      status: rStatus,
      daily_wage: 700,
      wage_amount: computeWageAmount(rStatus, 700),
      note: null,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    attendance.set(rAtt.id, rAtt);
  }

  const txnList: MemTxn[] = [
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      type: "PAYMENT",
      amount: 2000,
      txn_date: dayAgoISO(5),
      note: "Weekly cash payment",
      created_at: nowIso(),
      source: "payment",
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      type: "BONUS",
      amount: 300,
      txn_date: dayAgoISO(2),
      note: "Overtime bonus",
      created_at: nowIso(),
      source: "payment",
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: viru.id,
      type: "ADVANCE",
      amount: 1000,
      txn_date: dayAgoISO(7),
      note: "Mid-week advance",
      created_at: nowIso(),
      source: "advance",
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: ramesh.id,
      type: "PAYMENT",
      amount: 2500,
      txn_date: dayAgoISO(4),
      note: "UPI transfer",
      created_at: nowIso(),
      source: "payment",
    },
    {
      id: crypto.randomUUID(),
      contractor_id: contractor.id,
      worker_id: ramesh.id,
      type: "ADVANCE",
      amount: 500,
      txn_date: dayAgoISO(6),
      note: "Material pickup advance",
      created_at: nowIso(),
      source: "advance",
    },
  ];
  for (const t of txnList) transactions.set(t.id, t);
}

function withBalance(w: MemWorker) {
  let earned = 0;
  let bonus = 0;
  let payment = 0;
  let advance = 0;
  let deduction = 0;
  for (const a of attendance.values()) {
    if (a.worker_id === w.id) earned += a.wage_amount;
  }
  for (const t of transactions.values()) {
    if (t.worker_id !== w.id) continue;
    if (t.type === "BONUS") bonus += t.amount;
    else if (t.type === "PAYMENT") payment += t.amount;
    else if (t.type === "ADVANCE") advance += t.amount;
    else if (t.type === "DEDUCTION") deduction += t.amount;
  }
  return {
    ...w,
    earned: roundMoney(earned),
    bonus: roundMoney(bonus),
    payment: roundMoney(payment),
    advance: roundMoney(advance),
    deduction: roundMoney(deduction),
    balance: computeBalance({
      opening: w.opening_balance,
      carried: w.carried_balance,
      earned,
      bonus,
      payment,
      advance,
      deduction,
    }),
  };
}

function publicUser(u: MemUser) {
  return {
    id: u.id,
    role: u.role === "CONTRACTOR" ? ("contractor" as const) : ("worker" as const),
    email: u.email ?? "",
    username: u.username,
    full_name: u.full_name,
    business_name: u.business_name,
    phone: u.phone,
  };
}

function setAuthCookies(res: Response, user: MemUser): string {
  const token = jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
  const csrf = crypto.randomBytes(32).toString("hex");
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/" });
  res.cookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: "lax", path: "/" });
  return csrf;
}

function safeEq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function getUser(req: Request): MemUser | null {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string") return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub?: string };
    return payload.sub ? (users.get(payload.sub) ?? null) : null;
  } catch {
    return null;
  }
}

function requireUser(req: Request, res: Response, next: NextFunction) {
  const u = getUser(req);
  if (!u) {
    res.status(401).json({ error: "Please sign in to continue.", code: "UNAUTHORIZED" });
    return;
  }
  (req as Request & { memUser: MemUser }).memUser = u;
  next();
}

function requireContractor(req: Request, res: Response, next: NextFunction) {
  const u = (req as Request & { memUser?: MemUser }).memUser;
  if (!u || u.role !== "CONTRACTOR") {
    res.status(403).json({ error: "Only contractors can perform this action.", code: "FORBIDDEN" });
    return;
  }
  next();
}

function me(req: Request): MemUser {
  return (req as Request & { memUser: MemUser }).memUser;
}

function monthFilter(dateIso: string, month: string) {
  return dateIso.startsWith(`${month}-`);
}

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: ["http://localhost:8080", "http://localhost:5173"],
    credentials: true,
    allowedHeaders: ["Content-Type", CSRF_HEADER],
  }),
);
app.use(express.json());
app.use(cookieParser());

// CSRF guard
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const c = req.cookies?.[CSRF_COOKIE];
  const h = req.get(CSRF_HEADER);
  if (typeof c !== "string" || typeof h !== "string" || !safeEq(c, h)) {
    res.status(403).json({ error: "Invalid or missing CSRF token. Refresh and try again.", code: "CSRF_INVALID" });
    return;
  }
  next();
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", mode: "dev-preview-in-memory", timestamp: nowIso() });
});

app.get("/health/db", (_req, res) => {
  res.json({ status: "ok", database: "in-memory-preview" });
});

app.get("/api/auth/csrf", (req, res) => {
  const existing = req.cookies?.[CSRF_COOKIE];
  const csrfToken = typeof existing === "string" && existing.length >= 32 ? existing : crypto.randomBytes(32).toString("hex");
  res.cookie(CSRF_COOKIE, csrfToken, { httpOnly: false, sameSite: "lax", path: "/" });
  res.json({ csrfToken });
});

app.get("/api/auth/session", requireUser, (req, res) => {
  const u = me(req);
  const existing = req.cookies?.[CSRF_COOKIE];
  const csrfToken = typeof existing === "string" && existing.length >= 32 ? existing : crypto.randomBytes(32).toString("hex");
  res.cookie(CSRF_COOKIE, csrfToken, { httpOnly: false, sameSite: "lax", path: "/" });
  res.json({ user: publicUser(u), csrfToken });
});

app.post("/api/auth/register", async (req, res) => {
  const parsed = z
    .object({
      email: z.string().trim().email(),
      password: z.string().min(8).max(72),
      full_name: z.string().trim().min(1).max(120),
      business_name: z.string().trim().min(1).max(120),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if ([...users.values()].some((u) => u.email === email)) {
    res.status(409).json({ error: "An account with that email already exists." });
    return;
  }
  const u: MemUser = {
    id: crypto.randomUUID(),
    role: "CONTRACTOR",
    email,
    username: null,
    passwordHash: await bcrypt.hash(parsed.data.password, 10),
    full_name: parsed.data.full_name,
    business_name: parsed.data.business_name,
    phone: null,
    created_at: nowIso(),
  };
  users.set(u.id, u);
  const csrfToken = setAuthCookies(res, u);
  res.status(201).json({ user: publicUser(u), csrfToken });
});

app.post("/api/auth/contractor/login", async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  const user = [...users.values()].find((u) => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: "Wrong email or password." });
    return;
  }
  if (user.role !== "CONTRACTOR") {
    res.status(403).json({ error: "This is a worker account. Please use Worker login." });
    return;
  }
  const csrfToken = setAuthCookies(res, user);
  res.json({ user: publicUser(user), csrfToken });
});

app.post("/api/auth/worker/login", async (req, res) => {
  const username = normalizeUsername(String(req.body?.username ?? ""));
  const password = String(req.body?.password ?? "");
  const user = [...users.values()].find((u) => u.username === username);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: "Wrong username or password." });
    return;
  }
  if (user.role !== "WORKER") {
    res.status(403).json({ error: "This is not a worker account. Please use Contractor login." });
    return;
  }
  const csrfToken = setAuthCookies(res, user);
  res.json({ user: publicUser(user), csrfToken });
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", path: "/" });
  res.json({ ok: true });
});

app.post("/api/auth/change-password", requireUser, requireContractor, async (req, res) => {
  const u = me(req);
  const current = String(req.body?.current_password ?? "");
  const nextPw = String(req.body?.new_password ?? "");
  if (nextPw.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }
  if (!(await bcrypt.compare(current, u.passwordHash))) {
    res.status(400).json({ error: "Current password is incorrect." });
    return;
  }
  u.passwordHash = await bcrypt.hash(nextPw, 10);
  res.json({ ok: true });
});

app.get("/api/me", requireUser, (req, res) => {
  const u = me(req);
  if (u.role === "CONTRACTOR") {
    res.json({
      contractor: { id: u.id, full_name: u.full_name, business_name: u.business_name, phone: u.phone, created_at: u.created_at },
      worker: null,
    });
    return;
  }
  const w = [...workers.values()].find((x) => x.user_id === u.id) ?? null;
  if (!w) {
    res.json({ contractor: null, worker: null });
    return;
  }
  const c = users.get(w.contractor_id);
  res.json({
    contractor: c ? { id: c.id, full_name: c.full_name, business_name: c.business_name, phone: c.phone, created_at: c.created_at } : null,
    worker: withBalance(w),
  });
});

app.get("/api/me/attendance", requireUser, (req, res) => {
  const u = me(req);
  const month = String(req.query["month"] ?? "");
  const w = [...workers.values()].find((x) => x.user_id === u.id);
  if (!w) return void res.json({ rows: [], locations: [] });
  res.json({
    rows: [...attendance.values()]
      .filter((a) => a.worker_id === w.id && monthFilter(a.work_date, month))
      .sort((a, b) => b.work_date.localeCompare(a.work_date)),
    locations: [...locations.values()].filter((l) => l.contractor_id === w.contractor_id),
  });
});

app.get("/api/me/transactions", requireUser, (req, res) => {
  const u = me(req);
  const page = Number(req.query["page"] ?? 0) || 0;
  const w = [...workers.values()].find((x) => x.user_id === u.id);
  if (!w) return void res.json({ rows: [], total: 0 });
  const list = [...transactions.values()]
    .filter((t) => t.worker_id === w.id)
    .sort((a, b) => b.txn_date.localeCompare(a.txn_date) || b.created_at.localeCompare(a.created_at));
  res.json({ rows: list.slice(page * TXN_PAGE_SIZE, (page + 1) * TXN_PAGE_SIZE), total: list.length });
});

app.get("/api/me/assignments", requireUser, (req, res) => {
  const u = me(req);
  const w = [...workers.values()].find((x) => x.user_id === u.id);
  if (!w) return void res.json({ rows: [], locations: [] });
  res.json({
    rows: [...assignments.values()]
      .filter((a) => a.worker_id === w.id)
      .sort((a, b) => b.start_date.localeCompare(a.start_date)),
    locations: [...locations.values()].filter((l) => l.contractor_id === w.contractor_id),
  });
});

// Contractor endpoints
app.get("/api/workers", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const rows = [...workers.values()]
    .filter((w) => w.contractor_id === cid)
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .map(withBalance);
  res.json({ rows });
});

app.post("/api/workers", requireUser, requireContractor, async (req, res) => {
  const cid = me(req).id;
  const username = normalizeUsername(String(req.body?.username ?? ""));
  const password = String(req.body?.password ?? "");
  if (!USERNAME_PATTERN.test(username)) {
    res.status(400).json({ error: "Username: 3-30 characters, using letters, numbers, dot, dash or underscore." });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }
  if ([...users.values()].some((u) => u.username === username)) {
    res.status(409).json({ error: "That username is already taken." });
    return;
  }
  const wu: MemUser = {
    id: crypto.randomUUID(),
    role: "WORKER",
    email: null,
    username,
    passwordHash: await bcrypt.hash(password, 10),
    full_name: String(req.body?.full_name ?? "").trim(),
    business_name: "",
    phone: String(req.body?.phone ?? "").trim() || null,
    created_at: nowIso(),
  };
  const w: MemWorker = {
    id: crypto.randomUUID(),
    contractor_id: cid,
    user_id: wu.id,
    username,
    full_name: wu.full_name,
    phone: wu.phone,
    daily_wage: Number(req.body?.daily_wage ?? 0) || 0,
    opening_balance: Number(req.body?.opening_balance ?? 0) || 0,
    carried_balance: 0,
    is_active: true,
    joined_on: String(req.body?.joined_on ?? dayAgoISO(0)),
    created_at: nowIso(),
  };
  users.set(wu.id, wu);
  workers.set(w.id, w);
  res.status(201).json({ worker: withBalance(w) });
});

app.patch("/api/workers/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const w = workers.get(req.params["id"] ?? "");
  if (!w || w.contractor_id !== cid) return void res.status(404).json({ error: "Worker not found." });
  if (req.body?.full_name !== undefined) w.full_name = String(req.body.full_name).trim();
  if (req.body?.phone !== undefined) w.phone = req.body.phone ? String(req.body.phone).trim() : null;
  if (req.body?.daily_wage !== undefined) w.daily_wage = Number(req.body.daily_wage) || 0;
  if (req.body?.opening_balance !== undefined) w.opening_balance = Number(req.body.opening_balance) || 0;
  if (req.body?.joined_on !== undefined) w.joined_on = String(req.body.joined_on);
  if (req.body?.is_active !== undefined) w.is_active = Boolean(req.body.is_active);
  res.json({ worker: withBalance(w) });
});

app.patch("/api/workers/:id/password", requireUser, requireContractor, async (req, res) => {
  const cid = me(req).id;
  const w = workers.get(req.params["id"] ?? "");
  if (!w || w.contractor_id !== cid || !w.user_id) return void res.status(404).json({ error: "Worker not found." });
  const pw = String(req.body?.password ?? "");
  if (pw.length < 8) return void res.status(400).json({ error: "Password must be at least 8 characters." });
  const wu = users.get(w.user_id);
  if (wu) wu.passwordHash = await bcrypt.hash(pw, 10);
  res.json({ ok: true });
});

app.delete("/api/workers/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const w = workers.get(req.params["id"] ?? "");
  if (!w || w.contractor_id !== cid) return void res.status(404).json({ error: "Worker not found." });
  workers.delete(w.id);
  if (w.user_id) users.delete(w.user_id);
  for (const [k, a] of attendance) if (a.worker_id === w.id) attendance.delete(k);
  for (const [k, t] of transactions) if (t.worker_id === w.id) transactions.delete(k);
  for (const [k, a] of assignments) if (a.worker_id === w.id) assignments.delete(k);
  res.json({ ok: true });
});

app.get("/api/locations", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  res.json({
    rows: [...locations.values()]
      .filter((l) => l.contractor_id === cid)
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
});

app.post("/api/locations", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const l: MemLocation = {
    id: crypto.randomUUID(),
    contractor_id: cid,
    name: String(req.body?.name ?? "").trim(),
    address: req.body?.address ? String(req.body.address).trim() : null,
    is_active: true,
    created_at: nowIso(),
  };
  locations.set(l.id, l);
  res.status(201).json({ location: l });
});

app.patch("/api/locations/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const l = locations.get(req.params["id"] ?? "");
  if (!l || l.contractor_id !== cid) return void res.status(404).json({ error: "Location not found." });
  if (req.body?.name !== undefined) l.name = String(req.body.name).trim();
  if (req.body?.address !== undefined) l.address = req.body.address ? String(req.body.address).trim() : null;
  if (req.body?.is_active !== undefined) l.is_active = Boolean(req.body.is_active);
  res.json({ location: l });
});

app.delete("/api/locations/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const l = locations.get(req.params["id"] ?? "");
  if (!l || l.contractor_id !== cid) return void res.status(404).json({ error: "Location not found." });
  locations.delete(l.id);
  for (const [k, a] of assignments) if (a.location_id === l.id) assignments.delete(k);
  for (const a of attendance.values()) if (a.location_id === l.id) a.location_id = null;
  res.json({ ok: true });
});

app.get("/api/attendance", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const date = String(req.query["date"] ?? "");
  res.json({ rows: [...attendance.values()].filter((a) => a.contractor_id === cid && a.work_date === date) });
});

app.get("/api/attendance/worker/:workerId", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const workerId = req.params["workerId"] ?? "";
  const month = String(req.query["month"] ?? "");
  res.json({
    rows: [...attendance.values()]
      .filter((a) => a.contractor_id === cid && a.worker_id === workerId && monthFilter(a.work_date, month))
      .sort((a, b) => b.work_date.localeCompare(a.work_date)),
  });
});

app.put("/api/attendance", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const workerId = String(req.body?.worker_id ?? "");
  const workDate = String(req.body?.work_date ?? "");
  const status = String(req.body?.status ?? "PRESENT") as Status;
  const locationId = req.body?.location_id ?? null;
  const w = workers.get(workerId);
  if (!w || w.contractor_id !== cid) return void res.status(404).json({ error: "Worker not found." });
  const existing = [...attendance.values()].find((a) => a.worker_id === workerId && a.work_date === workDate);
  if (existing) {
    existing.status = status;
    existing.wage_amount = computeWageAmount(status, existing.daily_wage);
    if (req.body?.location_id !== undefined) existing.location_id = locationId;
    existing.updated_at = nowIso();
    return void res.json({ record: existing });
  }
  const rec: MemAttendance = {
    id: crypto.randomUUID(),
    contractor_id: cid,
    worker_id: workerId,
    location_id: locationId,
    work_date: workDate,
    status,
    daily_wage: w.daily_wage,
    wage_amount: computeWageAmount(status, w.daily_wage),
    note: req.body?.note ?? null,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  attendance.set(rec.id, rec);
  res.json({ record: rec });
});

app.post("/api/attendance/bulk", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const items = Array.isArray(req.body?.records) ? req.body.records : [];
  const saved: MemAttendance[] = [];
  for (const item of items) {
    const w = workers.get(String(item.worker_id ?? ""));
    if (!w || w.contractor_id !== cid) continue;
    const workDate = String(item.work_date ?? "");
    if ([...attendance.values()].some((a) => a.worker_id === w.id && a.work_date === workDate)) continue;
    const status = String(item.status ?? "PRESENT") as Status;
    const rec: MemAttendance = {
      id: crypto.randomUUID(),
      contractor_id: cid,
      worker_id: w.id,
      location_id: item.location_id ?? null,
      work_date: workDate,
      status,
      daily_wage: w.daily_wage,
      wage_amount: computeWageAmount(status, w.daily_wage),
      note: null,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    attendance.set(rec.id, rec);
    saved.push(rec);
  }
  res.status(201).json({ rows: saved, count: saved.length });
});

app.delete("/api/attendance/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const a = attendance.get(req.params["id"] ?? "");
  if (!a || a.contractor_id !== cid) return void res.status(404).json({ error: "Record not found." });
  attendance.delete(a.id);
  res.json({ ok: true });
});

app.get("/api/transactions", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const workerId = req.query["workerId"] ? String(req.query["workerId"]) : null;
  const page = Number(req.query["page"] ?? 0) || 0;
  const list = [...transactions.values()]
    .filter((t) => t.contractor_id === cid && (!workerId || t.worker_id === workerId))
    .sort((a, b) => b.txn_date.localeCompare(a.txn_date) || b.created_at.localeCompare(a.created_at));
  res.json({ rows: list.slice(page * TXN_PAGE_SIZE, (page + 1) * TXN_PAGE_SIZE), total: list.length });
});

app.post("/api/transactions", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const workerId = String(req.body?.worker_id ?? "");
  const w = workers.get(workerId);
  if (!w || w.contractor_id !== cid) return void res.status(404).json({ error: "Worker not found." });
  const type = String(req.body?.type ?? "PAYMENT") as TxnType;
  const txn: MemTxn = {
    id: crypto.randomUUID(),
    contractor_id: cid,
    worker_id: workerId,
    type,
    amount: Number(req.body?.amount ?? 0),
    txn_date: String(req.body?.txn_date ?? dayAgoISO(0)),
    note: req.body?.note ? String(req.body.note).trim() : null,
    created_at: nowIso(),
    source: type === "ADVANCE" ? "advance" : "payment",
  };
  transactions.set(txn.id, txn);
  res.status(201).json({ record: txn });
});

app.delete("/api/transactions/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const t = transactions.get(req.params["id"] ?? "");
  if (!t || t.contractor_id !== cid) return void res.status(404).json({ error: "Record not found." });
  transactions.delete(t.id);
  res.json({ ok: true });
});

app.get("/api/assignments", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const workerId = req.query["workerId"] ? String(req.query["workerId"]) : null;
  res.json({
    rows: [...assignments.values()]
      .filter((a) => a.contractor_id === cid && (!workerId || a.worker_id === workerId))
      .sort((a, b) => b.start_date.localeCompare(a.start_date)),
  });
});

app.post("/api/assignments", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const a: MemAssignment = {
    id: crypto.randomUUID(),
    contractor_id: cid,
    worker_id: String(req.body?.worker_id ?? ""),
    location_id: String(req.body?.location_id ?? ""),
    start_date: String(req.body?.start_date ?? dayAgoISO(0)),
    end_date: req.body?.end_date ? String(req.body.end_date) : null,
    note: req.body?.note ? String(req.body.note).trim() : null,
    created_at: nowIso(),
  };
  assignments.set(a.id, a);
  res.status(201).json({ assignment: a });
});

app.patch("/api/assignments/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const a = assignments.get(req.params["id"] ?? "");
  if (!a || a.contractor_id !== cid) return void res.status(404).json({ error: "Assignment not found." });
  if (req.body?.end_date !== undefined) a.end_date = req.body.end_date ? String(req.body.end_date) : null;
  res.json({ assignment: a });
});

app.delete("/api/assignments/:id", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const a = assignments.get(req.params["id"] ?? "");
  if (!a || a.contractor_id !== cid) return void res.status(404).json({ error: "Assignment not found." });
  assignments.delete(a.id);
  res.json({ ok: true });
});

app.get("/api/reports/attendance", requireUser, requireContractor, (req, res) => {
  const cid = me(req).id;
  const month = String(req.query["month"] ?? "");
  const map = new Map<string, { worker_id: string; present_days: number; half_days: number; absent_days: number; earned: number }>();
  for (const a of attendance.values()) {
    if (a.contractor_id !== cid || !monthFilter(a.work_date, month)) continue;
    let r = map.get(a.worker_id);
    if (!r) {
      r = { worker_id: a.worker_id, present_days: 0, half_days: 0, absent_days: 0, earned: 0 };
      map.set(a.worker_id, r);
    }
    if (a.status === "PRESENT") r.present_days += 1;
    else if (a.status === "HALF_DAY") r.half_days += 1;
    else r.absent_days += 1;
    r.earned = roundMoney(r.earned + a.wage_amount);
  }
  res.json({ rows: [...map.values()] });
});

void seedMemory().then(() => {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[DEV PREVIEW] In-memory Hajri API running at http://localhost:${PORT}`);
    console.log("  Contractor login -> abcd@gmail.com / 12345");
    console.log("  Worker login     -> viru / 7265957360");
    console.log("  WARNING: In-memory only (resets on restart). Configure backend/.env for Neon PostgreSQL.");
  });
});
