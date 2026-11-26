package annotation

import (
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"strconv"
	"time"
)

// accountVersion is the schema version that began recording the TERRA account
// signed in at each save (migrations[4]).
const accountVersion = 6

/*
AccountSaves lists the times the TERRA account saved an answer or a frame in
the project at dir, from since on, oldest first. Each is a row of
annotation_history or frame_history, so a save that changed nothing, which adds
no row, is not counted.

It opens the database read-only and never upgrades it, since the project may be
open in this application or kept by an earlier build. A project written before
version 6 recorded no account, so it holds no saves by one.
*/
func AccountSaves(dir, account string, since time.Time) ([]time.Time, error) {
	if account == "" {
		return nil, errors.New("count the saves of an account: no account given")
	}
	path := filepath.Join(dir, DBFile)
	dsn := (&url.URL{Scheme: "file", Path: path, RawQuery: "mode=ro&_pragma=busy_timeout(5000)"}).String()
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", path, err)
	}
	defer func() { _ = db.Close() }()
	var v string
	if err := db.QueryRow(`SELECT value FROM project WHERE key = 'schema_version'`).Scan(&v); err != nil {
		return nil, fmt.Errorf("read the schema version of %s: %w", path, err)
	}
	version, err := strconv.Atoi(v)
	if err != nil {
		return nil, fmt.Errorf("the project's schema version %q is not one this application wrote", v)
	}
	if version > schemaVersion {
		return nil, fmt.Errorf("the project was written with schema version %d by a newer version of the application; this one reads up to %d", version, schemaVersion)
	}
	if version < accountVersion {
		return nil, nil
	}
	from := since.UTC().Format(time.RFC3339)
	rows, err := db.Query(`SELECT saved_at FROM annotation_history WHERE annotator_account = ? AND saved_at >= ?
		UNION ALL
		SELECT saved_at FROM frame_history WHERE annotator_account = ? AND saved_at >= ?
		ORDER BY saved_at`, account, from, account, from)
	if err != nil {
		return nil, fmt.Errorf("count the saves of an account in %s: %w", path, err)
	}
	defer func() { _ = rows.Close() }()
	var out []time.Time
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return nil, fmt.Errorf("count the saves of an account in %s: %w", path, err)
		}
		t, err := time.Parse(time.RFC3339, s)
		if err != nil {
			return nil, fmt.Errorf("a save in %s has the time %q, which is not RFC 3339", path, s)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
