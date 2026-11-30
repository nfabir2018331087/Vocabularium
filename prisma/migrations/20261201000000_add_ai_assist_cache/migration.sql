CREATE TABLE "AiAssistCache" (
    "normalizedWord" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "response" JSONB,
    "provider" TEXT,
    "model" TEXT,
    "expiresAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiAssistCache_pkey" PRIMARY KEY ("normalizedWord", "version")
);

CREATE INDEX "AiAssistCache_expiresAt_idx" ON "AiAssistCache"("expiresAt");

-- Only the server's Prisma connection should access these shared records.
ALTER TABLE "AiAssistCache" ENABLE ROW LEVEL SECURITY;
