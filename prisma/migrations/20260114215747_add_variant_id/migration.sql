/*
  Warnings:

  - Added the required column `variantId` to the `ColorVariant` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ColorVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "targetColor" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_ColorVariant" ("createdAt", "id", "imageUrl", "productId", "targetColor") SELECT "createdAt", "id", "imageUrl", "productId", "targetColor" FROM "ColorVariant";
DROP TABLE "ColorVariant";
ALTER TABLE "new_ColorVariant" RENAME TO "ColorVariant";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
