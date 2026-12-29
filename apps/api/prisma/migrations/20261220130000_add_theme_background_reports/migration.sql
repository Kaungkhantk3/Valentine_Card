-- [wp1] Hand-written EXPAND migration (safe for tables with existing data).
-- * Only adds columns that are nullable or have defaults; existing rows get
--   themeId='valentine', bgUrl=NULL, bgX=bgY=0, bgScale=1, reportCount=0,
--   i.e. they keep rendering exactly as before.
-- * Nothing is dropped, renamed or narrowed.
-- Note: MySQL DDL is not transactional; this is a single ALTER statement.

ALTER TABLE `Card`
    ADD COLUMN `themeId` VARCHAR(16) NOT NULL DEFAULT 'valentine',
    ADD COLUMN `bgUrl` TEXT NULL,
    ADD COLUMN `bgX` DOUBLE NOT NULL DEFAULT 0,
    ADD COLUMN `bgY` DOUBLE NOT NULL DEFAULT 0,
    ADD COLUMN `bgScale` DOUBLE NOT NULL DEFAULT 1,
    ADD COLUMN `reportCount` INTEGER NOT NULL DEFAULT 0;
