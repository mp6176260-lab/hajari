-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CONTRACTOR', 'WORKER');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'HALF_DAY', 'ABSENT');

-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('PAYMENT', 'BONUS', 'DEDUCTION');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "email" VARCHAR(254),
    "username" VARCHAR(30),
    "password_hash" TEXT NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "business_name" VARCHAR(120),
    "phone" VARCHAR(30),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workers" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "user_id" UUID,
    "username" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(30),
    "daily_wage" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "carried_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "joined_on" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" VARCHAR(250),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_assignments" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "start_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" DATE,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "location_id" UUID,
    "work_date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "daily_wage" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "wage_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "type" "PaymentType" NOT NULL DEFAULT 'PAYMENT',
    "amount" DECIMAL(12,2) NOT NULL,
    "txn_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advances" (
    "id" UUID NOT NULL,
    "contractor_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "txn_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "advances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "workers_user_id_key" ON "workers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workers_username_key" ON "workers"("username");

-- CreateIndex
CREATE INDEX "workers_contractor_id_full_name_idx" ON "workers"("contractor_id", "full_name");

-- CreateIndex
CREATE UNIQUE INDEX "workers_id_contractor_id_key" ON "workers"("id", "contractor_id");

-- CreateIndex
CREATE INDEX "locations_contractor_id_name_idx" ON "locations"("contractor_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "locations_id_contractor_id_key" ON "locations"("id", "contractor_id");

-- CreateIndex
CREATE UNIQUE INDEX "locations_contractor_id_name_key" ON "locations"("contractor_id", "name");

-- CreateIndex
CREATE INDEX "work_assignments_worker_id_start_date_idx" ON "work_assignments"("worker_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "work_assignments_location_id_idx" ON "work_assignments"("location_id");

-- CreateIndex
CREATE INDEX "work_assignments_contractor_id_start_date_idx" ON "work_assignments"("contractor_id", "start_date" DESC);

-- CreateIndex
CREATE INDEX "attendance_contractor_id_work_date_idx" ON "attendance"("contractor_id", "work_date");

-- CreateIndex
CREATE INDEX "attendance_location_id_idx" ON "attendance"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_worker_id_work_date_key" ON "attendance"("worker_id", "work_date");

-- CreateIndex
CREATE INDEX "payments_worker_id_txn_date_id_idx" ON "payments"("worker_id", "txn_date" DESC, "id");

-- CreateIndex
CREATE INDEX "payments_contractor_id_txn_date_id_idx" ON "payments"("contractor_id", "txn_date" DESC, "id");

-- CreateIndex
CREATE INDEX "advances_worker_id_txn_date_id_idx" ON "advances"("worker_id", "txn_date" DESC, "id");

-- CreateIndex
CREATE INDEX "advances_contractor_id_txn_date_id_idx" ON "advances"("contractor_id", "txn_date" DESC, "id");

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_assignments" ADD CONSTRAINT "work_assignments_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_assignments" ADD CONSTRAINT "work_assignments_worker_id_contractor_id_fkey" FOREIGN KEY ("worker_id", "contractor_id") REFERENCES "workers"("id", "contractor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_assignments" ADD CONSTRAINT "work_assignments_location_id_contractor_id_fkey" FOREIGN KEY ("location_id", "contractor_id") REFERENCES "locations"("id", "contractor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_worker_id_contractor_id_fkey" FOREIGN KEY ("worker_id", "contractor_id") REFERENCES "workers"("id", "contractor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_worker_id_contractor_id_fkey" FOREIGN KEY ("worker_id", "contractor_id") REFERENCES "workers"("id", "contractor_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advances" ADD CONSTRAINT "advances_contractor_id_fkey" FOREIGN KEY ("contractor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advances" ADD CONSTRAINT "advances_worker_id_contractor_id_fkey" FOREIGN KEY ("worker_id", "contractor_id") REFERENCES "workers"("id", "contractor_id") ON DELETE CASCADE ON UPDATE CASCADE;

