/**
 * Non-destructive, idempotent importer from exported Supabase JSON files into Neon PostgreSQL via Prisma.
 *
 * Usage (Windows PowerShell, from backend/):
 *   $env:IMPORT_DIR = ".\supabase-export"
 *   $env:TEMP_PASSWORD = "ChangeMe123!"
 *   npm run import:supabase
 *
 * Expected JSON files inside IMPORT_DIR (exported from Supabase Table Editor or pg_dump/psql):
 *   - contractors.json
 *   - workers.json
 *   - locations.json
 *   - work_assignments.json
 *   - attendance.json
 *   - transactions.json
 *
 * Password hashes from Supabase auth.users are NOT copied; every imported user receives TEMP_PASSWORD
 * and should change it immediately after login.
 */
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import "dotenv/config";
import { PrismaClient, type AttendanceStatus, type PaymentType } from "@prisma/client";

const prisma = new PrismaClient();
const importDir = process.env["IMPORT_DIR"] || "./supabase-export";
const tempPassword = process.env["TEMP_PASSWORD"];

if (!tempPassword || tempPassword.length < 8) {
  console.error("Set TEMP_PASSWORD (min 8 chars) before running the import script.");
  process.exit(1);
}

function readJson<T>(filename: string): T[] {
  const fullPath = path.resolve(importDir, filename);
  if (!fs.existsSync(fullPath)) {
    console.log(`Skipping missing file: ${fullPath}`);
    return [];
  }
  return JSON.parse(fs.readFileSync(fullPath, "utf8")) as T[];
}

function toDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

async function main() {
  const hash = await bcrypt.hash(tempPassword!, 12);

  const contractors = readJson<{
    id: string;
    full_name: string;
    business_name: string;
    phone: string | null;
    email?: string | null;
  }>("contractors.json");

  const workers = readJson<{
    id: string;
    contractor_id: string;
    user_id: string | null;
    username: string;
    full_name: string;
    phone: string | null;
    daily_wage: number | string;
    opening_balance: number | string;
    carried_balance: number | string;
    is_active: boolean;
    joined_on: string;
  }>("workers.json");

  const locations = readJson<{
    id: string;
    contractor_id: string;
    name: string;
    address: string | null;
    is_active: boolean;
  }>("locations.json");

  const assignments = readJson<{
    id: string;
    contractor_id: string;
    worker_id: string;
    location_id: string;
    start_date: string;
    end_date: string | null;
    note: string | null;
  }>("work_assignments.json");

  const attendance = readJson<{
    id: string;
    contractor_id: string;
    worker_id: string;
    location_id: string | null;
    work_date: string;
    status: AttendanceStatus;
    daily_wage: number | string;
    wage_amount: number | string;
    note: string | null;
  }>("attendance.json");

  const transactions = readJson<{
    id: string;
    contractor_id: string;
    worker_id: string;
    type: "PAYMENT" | "ADVANCE" | "BONUS" | "DEDUCTION";
    amount: number | string;
    txn_date: string;
    note: string | null;
  }>("transactions.json");

  await prisma.$transaction(async (tx) => {
    for (const c of contractors) {
      const email = c.email?.trim().toLowerCase() || `contractor-${c.id}@migrated.hajri.local`;
      await tx.user.upsert({
        where: { id: c.id },
        update: { fullName: c.full_name, businessName: c.business_name, phone: c.phone },
        create: {
          id: c.id,
          role: "CONTRACTOR",
          email,
          passwordHash: hash,
          fullName: c.full_name,
          businessName: c.business_name,
          phone: c.phone,
        },
      });
    }

    for (const w of workers) {
      let workerUserId: string | null = w.user_id;
      if (workerUserId) {
        await tx.user.upsert({
          where: { id: workerUserId },
          update: { fullName: w.full_name, phone: w.phone, username: w.username },
          create: {
            id: workerUserId,
            role: "WORKER",
            username: w.username,
            passwordHash: hash,
            fullName: w.full_name,
            phone: w.phone,
          },
        });
      }
      await tx.worker.upsert({
        where: { id: w.id },
        update: {
          fullName: w.full_name,
          phone: w.phone,
          dailyWage: Number(w.daily_wage),
          openingBalance: Number(w.opening_balance),
          carriedBalance: Number(w.carried_balance),
          isActive: w.is_active,
          joinedOn: toDate(w.joined_on),
        },
        create: {
          id: w.id,
          contractorId: w.contractor_id,
          userId: workerUserId,
          username: w.username,
          fullName: w.full_name,
          phone: w.phone,
          dailyWage: Number(w.daily_wage),
          openingBalance: Number(w.opening_balance),
          carriedBalance: Number(w.carried_balance),
          isActive: w.is_active,
          joinedOn: toDate(w.joined_on),
        },
      });
    }

    for (const l of locations) {
      await tx.location.upsert({
        where: { id: l.id },
        update: { name: l.name, address: l.address, isActive: l.is_active },
        create: {
          id: l.id,
          contractorId: l.contractor_id,
          name: l.name,
          address: l.address,
          isActive: l.is_active,
        },
      });
    }

    for (const a of assignments) {
      await tx.workAssignment.upsert({
        where: { id: a.id },
        update: {
          startDate: toDate(a.start_date),
          endDate: a.end_date ? toDate(a.end_date) : null,
          note: a.note,
        },
        create: {
          id: a.id,
          contractorId: a.contractor_id,
          workerId: a.worker_id,
          locationId: a.location_id,
          startDate: toDate(a.start_date),
          endDate: a.end_date ? toDate(a.end_date) : null,
          note: a.note,
        },
      });
    }

    for (const att of attendance) {
      await tx.attendance.upsert({
        where: { id: att.id },
        update: {
          status: att.status,
          dailyWage: Number(att.daily_wage),
          wageAmount: Number(att.wage_amount),
          locationId: att.location_id,
          note: att.note,
        },
        create: {
          id: att.id,
          contractorId: att.contractor_id,
          workerId: att.worker_id,
          locationId: att.location_id,
          workDate: toDate(att.work_date),
          status: att.status,
          dailyWage: Number(att.daily_wage),
          wageAmount: Number(att.wage_amount),
          note: att.note,
        },
      });
    }

    let payCount = 0;
    let advCount = 0;
    for (const t of transactions) {
      if (t.type === "ADVANCE") {
        await tx.advance.upsert({
          where: { id: t.id },
          update: { amount: Number(t.amount), txnDate: toDate(t.txn_date), note: t.note },
          create: {
            id: t.id,
            contractorId: t.contractor_id,
            workerId: t.worker_id,
            amount: Number(t.amount),
            txnDate: toDate(t.txn_date),
            note: t.note,
          },
        });
        advCount++;
      } else {
        await tx.payment.upsert({
          where: { id: t.id },
          update: {
            type: t.type as PaymentType,
            amount: Number(t.amount),
            txnDate: toDate(t.txn_date),
            note: t.note,
          },
          create: {
            id: t.id,
            contractorId: t.contractor_id,
            workerId: t.worker_id,
            type: t.type as PaymentType,
            amount: Number(t.amount),
            txnDate: toDate(t.txn_date),
            note: t.note,
          },
        });
        payCount++;
      }
    }

    console.log(
      `Imported: ${contractors.length} contractors, ${workers.length} workers, ${locations.length} locations, ${assignments.length} assignments, ${attendance.length} attendance, ${payCount} payments, ${advCount} advances.`,
    );
  });
}

main()
  .catch((err) => {
    console.error("Import failed:", err);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
