package videoframe

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

// Video is a published video as the annotator gives it. It holds no name of
// the uploader or of anyone in it, and no transcribed speech.
type Video struct {
	URL      string `json:"url"`
	Platform string `json:"platform"`
	// PublishedAsShown is the publication date as the page writes it, and
	// PublishedDate the same as YYYY-MM-DD, or Unknown.
	PublishedAsShown string `json:"published_as_shown"`
	PublishedDate    string `json:"published_date"`
	// FileSHA256 and FileBytes identify a saved copy of the page or the
	// file, when one was saved.
	FileSHA256 string `json:"file_sha256"`
	FileBytes  *int64 `json:"file_bytes"`
}

var (
	youtubeID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	sha256Hex = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

/*
VideoKey names a video the same way whatever form its address takes: a
YouTube video as youtube:<id> from youtu.be/<id>, watch?v=<id>, shorts/<id>
or live/<id>, and any other as its host without www. or m. and its path
without the query, the fragment or a final slash.
*/
func VideoKey(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", fmt.Errorf("%q is not the address of a video page (https://…)", raw)
	}
	host := strings.ToLower(u.Hostname())
	host = strings.TrimPrefix(strings.TrimPrefix(host, "www."), "m.")
	path := strings.TrimSuffix(u.Path, "/")
	id := ""
	switch host {
	case "youtu.be":
		id = strings.TrimPrefix(path, "/")
	case "youtube.com":
		switch {
		case path == "/watch":
			id = u.Query().Get("v")
		case strings.HasPrefix(path, "/shorts/"), strings.HasPrefix(path, "/live/"), strings.HasPrefix(path, "/embed/"):
			id = path[strings.LastIndex(path, "/")+1:]
		}
	default:
		if path == "" {
			return "", fmt.Errorf("%q names a site, not a video", raw)
		}
		return host + path, nil
	}
	if !youtubeID.MatchString(id) {
		return "", fmt.Errorf("%q is not the address of one YouTube video", raw)
	}
	return "youtube:" + id, nil
}

// PlatformOf guesses the platform from an address, for the form to offer.
func PlatformOf(raw string) string {
	key, err := VideoKey(raw)
	if err != nil {
		return ""
	}
	if strings.HasPrefix(key, "youtube:") {
		return "youtube"
	}
	host, _, _ := strings.Cut(key, "/")
	for _, p := range []struct{ host, id string }{
		{"instagram.com", "instagram"}, {"tiktok.com", "tiktok"}, {"facebook.com", "facebook"},
		{"fb.watch", "facebook"}, {"kwai.com", "kwai"},
	} {
		if host == p.host || strings.HasSuffix(host, "."+p.host) {
			return p.id
		}
	}
	return "other"
}

// Check reports the first thing that keeps a video from being saved, and
// returns its key.
func (v *Video) Check() (string, error) {
	v.URL = strings.TrimSpace(v.URL)
	v.PublishedAsShown = strings.TrimSpace(v.PublishedAsShown)
	v.PublishedDate = strings.TrimSpace(v.PublishedDate)
	v.FileSHA256 = strings.ToLower(strings.TrimSpace(v.FileSHA256))
	key, err := VideoKey(v.URL)
	if err != nil {
		return "", err
	}
	if err := choose("platform", Platforms, v.Platform); err != nil {
		return "", err
	}
	if err := CheckDate("publication date", v.PublishedDate); err != nil {
		return "", err
	}
	if v.FileSHA256 != "" && !sha256Hex.MatchString(v.FileSHA256) {
		return "", errors.New("the SHA-256 of the saved copy is not 64 hexadecimal digits")
	}
	if (v.FileSHA256 == "") != (v.FileBytes == nil) {
		return "", errors.New("a saved copy needs both its SHA-256 and its size")
	}
	return key, nil
}
