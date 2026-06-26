-- CreateTable
CREATE TABLE "SmtpConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "gmailUser" TEXT,
    "gmailPass" TEXT,
    "updatedAt" DATETIME NOT NULL
);
