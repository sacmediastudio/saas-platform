-- CreateTable
CREATE TABLE "app_home_texts" (
    "id" TEXT NOT NULL DEFAULT 'home',
    "titleEs" TEXT,
    "subtitleEs" TEXT,
    "titleEn" TEXT,
    "subtitleEn" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_home_texts_pkey" PRIMARY KEY ("id")
);

