-- The original column holds the first selection. Old rows need no backfill.
CREATE TABLE revision_additional_types (
 revision_id TEXT NOT NULL REFERENCES submission_revisions(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position >= 0),
 type TEXT NOT NULL CHECK(length(trim(type)) > 0),
 PRIMARY KEY(revision_id,position), UNIQUE(revision_id,type)
);
CREATE TABLE program_item_additional_types (
 item_id TEXT NOT NULL REFERENCES program_items(id) ON DELETE CASCADE,
 position INTEGER NOT NULL CHECK(position >= 0),
 type TEXT NOT NULL CHECK(length(trim(type)) > 0),
 PRIMARY KEY(item_id,position), UNIQUE(item_id,type)
);

CREATE TRIGGER revision_type_insert BEFORE INSERT ON revision_additional_types
 WHEN (SELECT submitted_at FROM submission_revisions WHERE id=NEW.revision_id) IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'revision_frozen'); END;
CREATE TRIGGER revision_type_delete BEFORE DELETE ON revision_additional_types
 WHEN (SELECT submitted_at FROM submission_revisions WHERE id=OLD.revision_id) IS NOT NULL
 BEGIN SELECT RAISE(ABORT,'revision_frozen'); END;
-- Changes replace the rows inside the parent transaction.
CREATE TRIGGER revision_type_update BEFORE UPDATE ON revision_additional_types
 BEGIN SELECT RAISE(ABORT,'replace_type_selection'); END;

CREATE TRIGGER program_type_insert BEFORE INSERT ON program_item_additional_types
 WHEN NOT EXISTS (SELECT 1 FROM program_items i JOIN programs p ON p.id=i.program_id
                  WHERE i.id=NEW.item_id AND i.revision_id IS NULL AND p.locked=0)
 BEGIN SELECT RAISE(ABORT,'invalid_program_item'); END;
CREATE TRIGGER program_type_delete BEFORE DELETE ON program_item_additional_types
 WHEN EXISTS (SELECT 1 FROM program_items i JOIN programs p ON p.id=i.program_id
              WHERE i.id=OLD.item_id AND p.locked=1)
 BEGIN SELECT RAISE(ABORT,'program_locked'); END;
CREATE TRIGGER program_type_update BEFORE UPDATE ON program_item_additional_types
 BEGIN SELECT RAISE(ABORT,'replace_type_selection'); END;
