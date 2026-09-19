CREATE TABLE "setup_states" (
    "key" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "setup_states_pkey" PRIMARY KEY ("key")
);

-- Existing installations already have users and must never reopen bootstrap after this migration.
INSERT INTO "setup_states" ("key")
SELECT 'INITIAL_SETUP'
WHERE EXISTS (SELECT 1 FROM "users")
ON CONFLICT ("key") DO NOTHING;
