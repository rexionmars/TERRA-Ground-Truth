package annotation

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
)

/*
migrations take the project database from one version to the next:
migrations[0] from 1 to 2, migrations[1] from 2 to 3, and so on. A migration
only adds tables, columns or triggers, or marks a data-format change that
older builds must refuse to rewrite. It never rewrites a row of
annotation_history, whose triggers stay in force while it runs.
*/
var migrations = []string{
	// 2: the date of the imagery the reference screenshot shows, and the
	// moment the record was opened before each save.
	`ALTER TABLE annotation ADD COLUMN reference_date TEXT NOT NULL DEFAULT '';
ALTER TABLE annotation_history ADD COLUMN reference_date TEXT NOT NULL DEFAULT '';
ALTER TABLE annotation_history ADD COLUMN opened_at TEXT;`,
	// 3: the date and source of the basemap imagery a map capture shows at
	// the record.
	`ALTER TABLE image ADD COLUMN imagery_date TEXT NOT NULL DEFAULT '';
ALTER TABLE image ADD COLUMN imagery_source TEXT NOT NULL DEFAULT '';`,
	// 4: samples. A drawn sample and its records are never changed or
	// deleted; a replaced sample only gains superseded_at.
	`CREATE TABLE sample (
  id INTEGER PRIMARY KEY,
  layer TEXT NOT NULL,
  design TEXT NOT NULL,
  seed INTEGER NOT NULL,
  population INTEGER NOT NULL,
  strata TEXT NOT NULL,
  created_at TEXT NOT NULL,
  answers_before INTEGER NOT NULL,
  superseded_at TEXT
);
CREATE UNIQUE INDEX sample_current ON sample (layer) WHERE superseded_at IS NULL;
CREATE TABLE sample_record (
  sample_id INTEGER NOT NULL REFERENCES sample (id),
  fid INTEGER NOT NULL,
  stratum TEXT NOT NULL,
  draw_order INTEGER NOT NULL,
  PRIMARY KEY (sample_id, fid)
);
CREATE TRIGGER sample_fixed BEFORE UPDATE OF layer, design, seed, population, strata, created_at, answers_before ON sample
BEGIN SELECT RAISE(ABORT, 'a drawn sample is not changed'); END;
CREATE TRIGGER sample_superseded_once BEFORE UPDATE OF superseded_at ON sample WHEN OLD.superseded_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a drawn sample is not changed'); END;
CREATE TRIGGER sample_kept BEFORE DELETE ON sample
BEGIN SELECT RAISE(ABORT, 'a drawn sample is not deleted'); END;
CREATE TRIGGER sample_record_fixed BEFORE UPDATE ON sample_record
BEGIN SELECT RAISE(ABORT, 'a drawn sample is not changed'); END;
CREATE TRIGGER sample_record_kept BEFORE DELETE ON sample_record
BEGIN SELECT RAISE(ABORT, 'a drawn sample is not deleted'); END;`,
	// 5: video frames (video.go). A video and a site are never changed or
	// deleted; a frame keeps its video and its image, and its history only
	// receives rows. Every table is new: no existing row is touched.
	`CREATE TABLE video (
  id INTEGER PRIMARY KEY,
  video_key TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  platform TEXT NOT NULL,
  published_as_shown TEXT NOT NULL,
  published_date TEXT NOT NULL,
  file_sha256 TEXT NOT NULL DEFAULT '',
  file_bytes INTEGER,
  created_at TEXT NOT NULL
);
CREATE TRIGGER video_fixed BEFORE UPDATE ON video
BEGIN SELECT RAISE(ABORT, 'a saved video is not changed'); END;
CREATE TRIGGER video_kept BEFORE DELETE ON video
BEGIN SELECT RAISE(ABORT, 'a saved video is not deleted'); END;
CREATE TABLE site (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TRIGGER site_fixed BEFORE UPDATE ON site
BEGIN SELECT RAISE(ABORT, 'a saved site is not changed'); END;
CREATE TRIGGER site_kept BEFORE DELETE ON site
BEGIN SELECT RAISE(ABORT, 'a saved site is not deleted'); END;
CREATE TABLE frame (
  id INTEGER PRIMARY KEY,
  video_id INTEGER NOT NULL REFERENCES video (id),
  offset_s INTEGER NOT NULL CHECK (offset_s >= 0),
  image_path TEXT NOT NULL UNIQUE,
  image_sha256 TEXT NOT NULL,
  image_bytes INTEGER NOT NULL,
  image_width INTEGER,
  image_height INTEGER,
  blurred INTEGER NOT NULL CHECK (blurred = 1),
  site_id INTEGER NOT NULL REFERENCES site (id),
  answer TEXT NOT NULL,
  found TEXT NOT NULL,
  outside_boundaries INTEGER NOT NULL CHECK (outside_boundaries IN (0, 1)),
  road_km REAL,
  road_distance_km REAL,
  test_period INTEGER NOT NULL CHECK (test_period IN (0, 1)),
  test_period_reason TEXT NOT NULL,
  test_period_accepted_at TEXT,
  annotator TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL
);
CREATE TRIGGER frame_image_fixed BEFORE UPDATE OF video_id, offset_s, image_path, image_sha256, image_bytes,
  image_width, image_height, blurred, created_at ON frame
BEGIN SELECT RAISE(ABORT, 'a frame keeps its video and its image'); END;
CREATE TRIGGER frame_kept BEFORE DELETE ON frame
BEGIN SELECT RAISE(ABORT, 'a saved frame is not deleted'); END;
CREATE TABLE frame_history (
  id INTEGER PRIMARY KEY,
  frame_id INTEGER NOT NULL REFERENCES frame (id),
  revision INTEGER NOT NULL,
  site_id INTEGER NOT NULL,
  answer TEXT NOT NULL,
  found TEXT NOT NULL,
  outside_boundaries INTEGER NOT NULL,
  road_km REAL,
  road_distance_km REAL,
  test_period INTEGER NOT NULL,
  test_period_reason TEXT NOT NULL,
  test_period_accepted_at TEXT,
  annotator TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  opened_at TEXT
);
CREATE INDEX frame_history_frame ON frame_history (frame_id);
CREATE TRIGGER frame_history_no_update BEFORE UPDATE ON frame_history
BEGIN SELECT RAISE(ABORT, 'frame_history only receives additions'); END;
CREATE TRIGGER frame_history_no_delete BEFORE DELETE ON frame_history
BEGIN SELECT RAISE(ABORT, 'frame_history only receives additions'); END;`,
	// 6: the TERRA account signed in at each save (TERRA-account), beside
	// the annotator's name. Rows saved before it, or with nobody signed in,
	// hold ''. Columns only: no existing row is rewritten.
	`ALTER TABLE annotation ADD COLUMN annotator_account TEXT NOT NULL DEFAULT '';
ALTER TABLE annotation_history ADD COLUMN annotator_account TEXT NOT NULL DEFAULT '';
ALTER TABLE frame ADD COLUMN annotator_account TEXT NOT NULL DEFAULT '';
ALTER TABLE frame_history ADD COLUMN annotator_account TEXT NOT NULL DEFAULT '';`,
	// 7: answer JSON can now carry versioned segmentations. No table changes:
	// the version bump keeps older builds from silently dropping that field.
	`SELECT 1;`,
	// 8: segmented vehicles can carry their outcome, difficulty and recovery
	// interventions. Older builds must refuse to rewrite those annotations.
	`SELECT 1;`,
	// 9: a stuck vehicle can link the vehicle that pulled it. Older builds
	// must refuse to rewrite those annotations.
	`SELECT 1;`,
	// 10: climate retrievals are append-only snapshots linked to the saved
	// frame and its answer revision; refreshing never rewrites an observation.
	`CREATE TABLE frame_climate (
  id INTEGER PRIMARY KEY,
  frame_id INTEGER NOT NULL REFERENCES frame (id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  retrieved_at TEXT NOT NULL,
  snapshot TEXT NOT NULL
);
CREATE INDEX frame_climate_frame ON frame_climate (frame_id, id);
CREATE TRIGGER frame_climate_no_update BEFORE UPDATE ON frame_climate
BEGIN SELECT RAISE(ABORT, 'frame climate observations only receive additions'); END;
CREATE TRIGGER frame_climate_no_delete BEFORE DELETE ON frame_climate
BEGIN SELECT RAISE(ABORT, 'frame climate observations only receive additions'); END;`,
	// 12: saved frames can receive a new, blurred image. The former image
	// stays in the project and is marked removed when its replacement is saved.
	`CREATE TABLE frame_image_history (
  id INTEGER PRIMARY KEY,
  frame_id INTEGER NOT NULL REFERENCES frame (id),
  revision INTEGER NOT NULL CHECK (revision > 0),
  image_path TEXT NOT NULL UNIQUE,
  image_sha256 TEXT NOT NULL,
  image_bytes INTEGER NOT NULL,
  image_width INTEGER,
  image_height INTEGER,
  removed_at TEXT NOT NULL,
  UNIQUE (frame_id, revision)
);
CREATE INDEX frame_image_history_frame ON frame_image_history (frame_id, revision);
CREATE TRIGGER frame_image_history_no_update BEFORE UPDATE ON frame_image_history
BEGIN SELECT RAISE(ABORT, 'frame image history only receives additions'); END;
CREATE TRIGGER frame_image_history_no_delete BEFORE DELETE ON frame_image_history
BEGIN SELECT RAISE(ABORT, 'frame image history only receives additions'); END;
DROP TRIGGER frame_image_fixed;
CREATE TRIGGER frame_image_fixed BEFORE UPDATE OF video_id, offset_s, image_path, image_sha256, image_bytes,
  image_width, image_height, blurred, created_at ON frame
WHEN NEW.video_id IS NOT OLD.video_id OR NEW.offset_s IS NOT OLD.offset_s
  OR NEW.blurred IS NOT OLD.blurred OR NEW.created_at IS NOT OLD.created_at
  OR (
    (NEW.image_path IS NOT OLD.image_path OR NEW.image_sha256 IS NOT OLD.image_sha256
      OR NEW.image_bytes IS NOT OLD.image_bytes OR NEW.image_width IS NOT OLD.image_width
      OR NEW.image_height IS NOT OLD.image_height)
    AND NOT EXISTS (
      SELECT 1 FROM frame_image_history h
      WHERE h.frame_id = OLD.id AND h.revision = OLD.revision
        AND h.image_path = OLD.image_path AND h.image_sha256 = OLD.image_sha256
        AND h.image_bytes = OLD.image_bytes AND h.image_width IS OLD.image_width
        AND h.image_height IS OLD.image_height
    )
  )
BEGIN SELECT RAISE(ABORT, 'a frame keeps its video and its image history'); END;`,
}

// schemaVersion is the version this build of the application writes.
var schemaVersion = len(migrations) + 1

// SchemaVersion is the version of the project database this build writes.
func SchemaVersion() int { return schemaVersion }

// migrateTx applies, inside tx, every migration after version from.
func migrateTx(tx *sql.Tx, from int) error {
	for v := from; v < schemaVersion; v++ {
		if _, err := tx.Exec(migrations[v-1]); err != nil {
			return fmt.Errorf("upgrade the project database to version %d: %w", v+1, err)
		}
	}
	if _, err := tx.Exec(`UPDATE project SET value = ? WHERE key = 'schema_version'`,
		strconv.Itoa(schemaVersion)); err != nil {
		return fmt.Errorf("upgrade the project database: %w", err)
	}
	return nil
}

/*
migrate brings an opened project written at version v up to schemaVersion.
Before the first change it copies the database to
annotations.schema-<v>.sqlite beside it, so the project as an earlier build
left it can still be read by that build. A project from a later build is
refused rather than read with columns this build does not know.
*/
func (p *Project) migrate(v string) error {
	from, err := strconv.Atoi(v)
	if err != nil || from < 1 {
		return fmt.Errorf("the project's schema version %q is not one this application wrote", v)
	}
	if from > schemaVersion {
		return fmt.Errorf("the project was written with schema version %d by a newer version of the application; this one reads up to %d", from, schemaVersion)
	}
	if from == schemaVersion {
		return nil
	}
	if err := copyNew(filepath.Join(p.dir, DBFile),
		filepath.Join(p.dir, fmt.Sprintf("annotations.schema-%d.sqlite", from))); err != nil {
		return fmt.Errorf("keep a copy of the project database before upgrading it: %w", err)
	}
	tx, err := p.db.Begin()
	if err != nil {
		return fmt.Errorf("upgrade the project database: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := migrateTx(tx, from); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("upgrade the project database: %w", err)
	}
	return nil
}

// copyNew copies src to dst, which must not exist; an existing dst, a copy
// an earlier attempt made, is kept as it is.
func copyNew(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if errors.Is(err, fs.ErrExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		_ = os.Remove(dst)
		return err
	}
	return out.Close()
}
