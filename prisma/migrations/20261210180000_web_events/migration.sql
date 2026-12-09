-- CreateTable
CREATE TABLE "web_events" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "tenantSlug" TEXT,
    "category" TEXT,
    "lang" TEXT,

    CONSTRAINT "web_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "web_events_createdAt_idx" ON "web_events"("createdAt");

-- CreateIndex
CREATE INDEX "web_events_kind_createdAt_idx" ON "web_events"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "web_events_tenantSlug_createdAt_idx" ON "web_events"("tenantSlug", "createdAt");

