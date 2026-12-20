-- Hand-written EXPAND migration (safe for tables with existing data).
-- * Only adds nullable/defaulted columns, indexes and a self-referencing FK.
-- * Backfills editTokenHash from the legacy plaintext editToken.
-- * Does NOT drop or modify the legacy `editToken` column (contract step later).
-- * The only DROP is the redundant non-unique index on editToken; the UNIQUE
--   index `Card_editToken_key` on the same column remains, so lookups by
--   editToken stay indexed. No data is removed.
-- Note: MySQL DDL is not transactional. Every statement here is safe to
-- inspect/re-apply manually if the migration is interrupted part-way.

-- 1) New columns (all nullable or with defaults -> no table rewrite of data needed)
ALTER TABLE `Card`
    ADD COLUMN `editTokenHash` CHAR(64) NULL,
    ADD COLUMN `status` ENUM('DRAFT', 'PUBLISHED', 'DELETED', 'BLOCKED') NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN `parentId` INTEGER NULL,
    ADD COLUMN `expiresAt` DATETIME(3) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3);

-- 2) Backfill token hashes for existing cards (lowercase hex SHA-256, same
--    format the API computes with crypto.createHash("sha256").digest("hex")).
UPDATE `Card`
SET `editTokenHash` = SHA2(`editToken`, 256)
WHERE `editToken` IS NOT NULL AND `editTokenHash` IS NULL;

-- 3) Indexes (unique created after backfill; editToken is already UNIQUE so
--    the hashes are unique too).
CREATE UNIQUE INDEX `Card_editTokenHash_key` ON `Card`(`editTokenHash`);
CREATE INDEX `Card_parentId_idx` ON `Card`(`parentId`);
CREATE INDEX `Card_status_expiresAt_idx` ON `Card`(`status`, `expiresAt`);

-- 4) Reply relation (self FK). Deleting a parent row keeps the reply.
ALTER TABLE `Card` ADD CONSTRAINT `Card_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Card`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 5) Redundant duplicate of the UNIQUE index Card_editToken_key.
DROP INDEX `Card_editToken_idx` ON `Card`;
