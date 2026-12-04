package main

import (
	"net/url"
	"testing"

	"github.com/ragassets/gateway/internal/api"
	"github.com/ragassets/gateway/internal/render/raster"
)

func TestBuildRequest_EyeColor(t *testing.T) {
	blue := raster.Color{R: 0x2f, G: 0x6f, B: 0xd0, A: 0xFF}
	cases := []struct {
		query   string
		want    *raster.Color
		wantErr bool
	}{
		{query: "job=1"},
		{query: "job=1&eyeColor=2f6fd0", want: &blue},
		{query: "job=1&eyeColor=%232f6fd0", want: &blue},
		{query: "job=1&eyeColor=2F6FD0", want: &blue},
		// Unlike the skin params, the two may be combined: they repaint different
		// palette entries, so neither hides the other.
		{query: "job=1&eyeColor=2f6fd0&skinColor=c9a07f", want: &blue},
		{query: "job=1&eyeColor=2f6fd0&skinTone=3", want: &blue},
		{query: "job=1&eyeColor=xyz", wantErr: true},
		{query: "job=1&eyeColor=2f6", wantErr: true},
		{query: "job=1&eyeColor=2f6fd0ff", wantErr: true},
	}
	for _, tc := range cases {
		q, err := url.ParseQuery(tc.query)
		if err != nil {
			t.Fatalf("bad test query %q: %v", tc.query, err)
		}
		req, _, err := api.BuildRequest(q)
		if tc.wantErr {
			if err == nil {
				t.Errorf("%s: expected an error, got none", tc.query)
			}
			continue
		}
		if err != nil {
			t.Errorf("%s: %v", tc.query, err)
			continue
		}
		switch {
		case tc.want == nil && req.EyeColor != nil:
			t.Errorf("%s: EyeColor = %+v, want nil", tc.query, *req.EyeColor)
		case tc.want != nil && req.EyeColor == nil:
			t.Errorf("%s: EyeColor = nil, want %+v", tc.query, *tc.want)
		case tc.want != nil && *req.EyeColor != *tc.want:
			t.Errorf("%s: EyeColor = %+v, want %+v", tc.query, *req.EyeColor, *tc.want)
		}
	}
}

// TestETag_EyeColorIsPartOfTheKey — renders are cached for a year by URL, so a
// different eye colour has to be a different validator.
func TestETag_EyeColorIsPartOfTheKey(t *testing.T) {
	a, _ := url.ParseQuery("job=1&eyeColor=2f6fd0")
	b, _ := url.ParseQuery("job=1&eyeColor=d02f6f")
	plain, _ := url.ParseQuery("job=1")
	if api.ETagFor(a) == api.ETagFor(b) {
		t.Error("two eye colours share an ETag")
	}
	if api.ETagFor(a) == api.ETagFor(plain) {
		t.Error("an eye colour shares its ETag with the plain render")
	}
}
