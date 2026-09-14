CREATE TABLE "workers" (
    "id" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "hourlyRate" DECIMAL(18,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "work_entries" (
    "id" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "workDate" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "hours" DECIMAL(6,2) NOT NULL,
    "hourlyRate" DECIMAL(18,2) NOT NULL,
    "activity" TEXT,
    "notes" TEXT,
    "isVoided" BOOLEAN NOT NULL DEFAULT false,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "worker_payments" (
    "id" UUID NOT NULL,
    "workerId" UUID NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "worker_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "workers_isActive_lastName_firstName_idx" ON "workers"("isActive", "lastName", "firstName");
CREATE INDEX "work_entries_workerId_workDate_idx" ON "work_entries"("workerId", "workDate");
CREATE INDEX "work_entries_cropId_workDate_idx" ON "work_entries"("cropId", "workDate");
CREATE INDEX "worker_payments_workerId_periodStart_periodEnd_idx" ON "worker_payments"("workerId", "periodStart", "periodEnd");
ALTER TABLE "work_entries" ADD CONSTRAINT "work_entries_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "work_entries" ADD CONSTRAINT "work_entries_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "worker_payments" ADD CONSTRAINT "worker_payments_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
