/**
 * Local/testing demo data seed script for PostgreSQL (via Prisma).
 * NEVER runs automatically in production.
 *
 * Usage (Windows PowerShell, from backend/):
 *   npm run seed:demo
 *
 * Creates/updates:
 *   - Demo Contractor: email=abcd@gmail.com  password=12345  (demo/testing ONLY!)
 *   - Demo Worker:     username=viru         password=7265957360
 *   - Additional sample workers, sites, assignments, attendance, payments & advances
 */
import bcrypt from "bcryptjs";
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

if (process.env["NODE_ENV"] === "production" && process.env["ALLOW_DEMO_SEED"] !== "true") {
  console.error("Refusing to seed demo accounts with weak passwords in production.");
  process.exit(1);
}

const prisma = new PrismaClient();

const CONTRACTOR_EMAIL = "abcd@gmail.com";
const CONTRACTOR_PASS = "12345";
const WORKER_USERNAME = "viru";
const WORKER_PASS = "7265957360";

function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}

async function main() {
  const [contractorHash, workerHash] = await Promise.all([
    bcrypt.hash(CONTRACTOR_PASS, 12),
    bcrypt.hash(WORKER_PASS, 12),
  ]);

  const contractor = await prisma.user.upsert({
    where: { email: CONTRACTOR_EMAIL },
    update: { passwordHash: contractorHash, fullName: "Demo Contractor", businessName: "Hajri Demo Builders" },
    create: {
      role: "CONTRACTOR",
      email: CONTRACTOR_EMAIL,
      passwordHash: contractorHash,
      fullName: "Demo Contractor",
      businessName: "Hajri Demo Builders",
      phone: "9876543210",
    },
  });

  const siteA = await prisma.location.upsert({
    where: { contractorId_name: { contractorId: contractor.id, name: "City Center Site" } },
    update: { address: "Plot 12, Ring Road", isActive: true },
    create: {
      contractorId: contractor.id,
      name: "City Center Site",
      address: "Plot 12, Ring Road",
      isActive: true,
    },
  });

  const siteB = await prisma.location.upsert({
    where: { contractorId_name: { contractorId: contractor.id, name: "Metro Plaza Block B" } },
    update: { address: "Station Road", isActive: true },
    create: {
      contractorId: contractor.id,
      name: "Metro Plaza Block B",
      address: "Station Road",
      isActive: true,
    },
  });

  const viruUser = await prisma.user.upsert({
    where: { username: WORKER_USERNAME },
    update: { passwordHash: workerHash, fullName: "Viru Sharma", phone: "7265957360" },
    create: {
      role: "WORKER",
      username: WORKER_USERNAME,
      passwordHash: workerHash,
      fullName: "Viru Sharma",
      phone: "7265957360",
    },
  });

  const viru = await prisma.worker.upsert({
    where: { username: WORKER_USERNAME },
    update: {
      contractorId: contractor.id,
      userId: viruUser.id,
      fullName: "Viru Sharma",
      phone: "7265957360",
      dailyWage: 650,
      openingBalance: 1000,
      isActive: true,
    },
    create: {
      contractorId: contractor.id,
      userId: viruUser.id,
      username: WORKER_USERNAME,
      fullName: "Viru Sharma",
      phone: "7265957360",
      dailyWage: 650,
      openingBalance: 1000,
      carriedBalance: 0,
      isActive: true,
      joinedOn: daysAgo(45),
    },
  });

  const rameshUser = await prisma.user.upsert({
    where: { username: "ramesh" },
    update: { passwordHash: workerHash, fullName: "Ramesh Patel" },
    create: {
      role: "WORKER",
      username: "ramesh",
      passwordHash: workerHash,
      fullName: "Ramesh Patel",
      phone: "9988776655",
    },
  });

  const ramesh = await prisma.worker.upsert({
    where: { username: "ramesh" },
    update: { contractorId: contractor.id, userId: rameshUser.id, dailyWage: 700, isActive: true },
    create: {
      contractorId: contractor.id,
      userId: rameshUser.id,
      username: "ramesh",
      fullName: "Ramesh Patel",
      phone: "9988776655",
      dailyWage: 700,
      openingBalance: 500,
      carriedBalance: 0,
      isActive: true,
      joinedOn: daysAgo(60),
    },
  });

  // Work assignments (idempotent check)
  const existingAsg = await prisma.workAssignment.count({ where: { contractorId: contractor.id } });
  if (existingAsg === 0) {
    await prisma.workAssignment.createMany({
      data: [
        {
          contractorId: contractor.id,
          workerId: viru.id,
          locationId: siteB.id,
          startDate: daysAgo(40),
          endDate: daysAgo(15),
          note: "Foundation work",
        },
        {
          contractorId: contractor.id,
          workerId: viru.id,
          locationId: siteA.id,
          startDate: daysAgo(14),
          note: "Main plastering work",
        },
        {
          contractorId: contractor.id,
          workerId: ramesh.id,
          locationId: siteB.id,
          startDate: daysAgo(30),
          note: "Electrical conduit work",
        },
      ],
    });
  }

  // Last 10 days of sample attendance for Viru and Ramesh
  const statuses: Array<"PRESENT" | "HALF_DAY" | "ABSENT"> = [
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
    const status = statuses[i]!;
    const workDate = daysAgo(i);
    const viruWage = status === "PRESENT" ? 650 : status === "HALF_DAY" ? 325 : 0;
    const rameshWage = status === "PRESENT" ? 700 : status === "HALF_DAY" ? 350 : 0;

    await prisma.attendance.upsert({
      where: { workerId_workDate: { workerId: viru.id, workDate } },
      update: {},
      create: {
        contractorId: contractor.id,
        workerId: viru.id,
        locationId: siteA.id,
        workDate,
        status,
        dailyWage: 650,
        wageAmount: viruWage,
      },
    });
    await prisma.attendance.upsert({
      where: { workerId_workDate: { workerId: ramesh.id, workDate } },
      update: {},
      create: {
        contractorId: contractor.id,
        workerId: ramesh.id,
        locationId: siteB.id,
        workDate,
        status: i === 2 ? "ABSENT" : "PRESENT",
        dailyWage: 700,
        wageAmount: i === 2 ? 0 : 700,
      },
    });
  }

  // Sample payments & advances (only if none exist yet so reruns stay idempotent)
  const existingPay = await prisma.payment.count({ where: { contractorId: contractor.id } });
  if (existingPay === 0) {
    await prisma.payment.createMany({
      data: [
        {
          contractorId: contractor.id,
          workerId: viru.id,
          type: "PAYMENT",
          amount: 2000,
          txnDate: daysAgo(5),
          note: "Weekly cash payment",
        },
        {
          contractorId: contractor.id,
          workerId: viru.id,
          type: "BONUS",
          amount: 300,
          txnDate: daysAgo(2),
          note: "Overtime bonus",
        },
        {
          contractorId: contractor.id,
          workerId: ramesh.id,
          type: "PAYMENT",
          amount: 2500,
          txnDate: daysAgo(4),
          note: "UPI transfer",
        },
      ],
    });
  }

  const existingAdv = await prisma.advance.count({ where: { contractorId: contractor.id } });
  if (existingAdv === 0) {
    await prisma.advance.createMany({
      data: [
        {
          contractorId: contractor.id,
          workerId: viru.id,
          amount: 1000,
          txnDate: daysAgo(7),
          note: "Mid-week advance",
        },
        {
          contractorId: contractor.id,
          workerId: ramesh.id,
          amount: 500,
          txnDate: daysAgo(6),
          note: "Material pickup advance",
        },
      ],
    });
  }

  console.log("Demo data seeded successfully:");
  console.log(`  Contractor -> email: ${CONTRACTOR_EMAIL} | password: ${CONTRACTOR_PASS}`);
  console.log(`  Worker     -> username: ${WORKER_USERNAME} | password: ${WORKER_PASS}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
