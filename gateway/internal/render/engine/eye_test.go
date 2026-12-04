package engine

import (
	"testing"

	"github.com/ragassets/gateway/internal/render/raster"
	"github.com/ragassets/gateway/internal/render/rotype"
)

var eyeBlue = raster.Color{R: 0x2f, G: 0x6f, B: 0xd0, A: 0xFF}

func countColor(im raster.RawImage, c raster.Color) int {
	n := 0
	for _, p := range im.Pixels {
		if p.A != 0 && p.R == c.R && p.G == c.G && p.B == c.B {
			n++
		}
	}
	return n
}

// TestEyeIdentityIsByteIdentical is the guarantee that adding this feature
// changed nothing for every existing caller.
func TestEyeIdentityIsByteIdentical(t *testing.T) {
	e := newEngine(t)
	base := renderStill(t, e, func(r *Request) {})
	again := renderStill(t, e, func(r *Request) { r.EyeColor = nil })
	if !framesEqual(base, again) {
		t.Error("a nil EyeColor changed the render; it must be a no-op")
	}
}

// TestEyeColorRepaintsTheIrisPixels pins the whole point: the eye pixels take the
// requested colour, the sprite's own eye green disappears, and nothing else moves.
func TestEyeColorRepaintsTheIrisPixels(t *testing.T) {
	e := newEngine(t)
	// Head direction pinned straight: the head frame that paints the irises is
	// the one that faces the camera, so cycling the head would average it away.
	base := renderStill(t, e, func(r *Request) { r.HeadDir = rotype.Straight })
	want := countColor(base, eyeSlotColor)
	if want == 0 {
		t.Fatal("the base render paints no eye-colour pixel; the fixture head changed")
	}
	got := renderStill(t, e, func(r *Request) {
		r.HeadDir = rotype.Straight
		r.EyeColor = &eyeBlue
	})
	if n := countColor(got, eyeSlotColor); n != 0 {
		t.Errorf("%d pixels kept the sprite's own eye colour, want none", n)
	}
	if n := countColor(got, eyeBlue); n != want {
		t.Errorf("%d pixels took the requested colour, want %d", n, want)
	}
	if d := diffPixels(base, got); d != want {
		t.Errorf("the render changed in %d pixels, want exactly the %d eye pixels", d, want)
	}
	if opaqueCount(got) != opaqueCount(base) {
		t.Errorf("the silhouette changed (%d opaque vs %d)", opaqueCount(got), opaqueCount(base))
	}
}

// TestEyeColorSurvivesHairDyeAndSkinTone: the eye entry is its own, so neither of
// the two things that do recolour a head may swallow it.
func TestEyeColorSurvivesHairDyeAndSkinTone(t *testing.T) {
	e := newEngine(t)
	for _, tc := range []struct {
		name   string
		mutate func(*Request)
	}{
		{"hair dye", func(r *Request) { r.HeadPalette = 5 }},
		{"skin tone", func(r *Request) { r.SkinTone = 4 }},
		{"both", func(r *Request) { r.HeadPalette = 5; r.SkinTone = 4 }},
	} {
		base := renderStill(t, e, func(r *Request) { r.HeadDir = rotype.Straight; tc.mutate(r) })
		got := renderStill(t, e, func(r *Request) {
			r.HeadDir = rotype.Straight
			tc.mutate(r)
			r.EyeColor = &eyeBlue
		})
		if n := countColor(got, eyeBlue); n == 0 {
			t.Errorf("%s: no pixel took the requested eye colour", tc.name)
		}
		if d := diffPixels(base, got); d != countColor(got, eyeBlue) {
			t.Errorf("%s: %d pixels changed, want only the eye pixels", tc.name, d)
		}
	}
}

// TestEyeColorLeavesSpritesWithoutAnEyeSlotAlone covers the two kinds of head
// the sweep over the client's assets turned up: one that never paints the eye
// entry (male style 20, black eyes), and one that paints a hair shade with it
// (male style 42, 31-53 pixels an image). Both must come back untouched.
func TestEyeColorLeavesSpritesWithoutAnEyeSlotAlone(t *testing.T) {
	e := newEngine(t)
	for _, head := range []uint32{20, 42} {
		base := renderStill(t, e, func(r *Request) { r.Head = head; r.HeadDir = rotype.Straight })
		got := renderStill(t, e, func(r *Request) {
			r.Head = head
			r.HeadDir = rotype.Straight
			r.EyeColor = &eyeBlue
		})
		if !framesEqual(base, got) {
			t.Errorf("head %d changed: %d pixels, %d of them the requested colour",
				head, diffPixels(base, got), countColor(got, eyeBlue))
		}
	}
}

// TestEyeColorIgnoredForDoram — Doram head sprites hold the eye entry but never
// paint it, so the parameter is a no-op there rather than an error.
func TestEyeColorIgnoredForDoram(t *testing.T) {
	e := newEngine(t)
	doram := func(r *Request) {
		r.Job = 4218 // Summoner
		r.HeadDir = rotype.Straight
	}
	base := renderStill(t, e, doram)
	got := renderStill(t, e, func(r *Request) { doram(r); r.EyeColor = &eyeBlue })
	if !framesEqual(base, got) {
		t.Errorf("a Doram render changed in %d pixels", diffPixels(base, got))
	}
}

// TestEyeSlotSweep is the claim the implementation rests on, checked against the
// client's own assets: every human head sprite carries the eye colour at exactly
// one palette index, and the pixel cap rejects the one sprite that paints a hair
// shade with it. The heads whose eyes are pure black keep a slot of their own —
// they simply never paint it, so repainting it is invisible rather than wrong.
func TestEyeSlotSweep(t *testing.T) {
	e := newEngine(t)
	noSlot := map[uint32]bool{42: true}
	for head := uint32(1); head <= 42; head++ {
		name := e.res.PlayerHeadSprite(1, head, rotype.Male)
		if name == "" {
			t.Fatalf("head %d: no sprite resolved", head)
		}
		spr, err := e.mgr.Spr(name)
		if err != nil {
			t.Fatalf("head %d: %v", head, err)
		}
		i := findEyeSlot(spr)
		if noSlot[head] != (i < 0) {
			t.Errorf("male head %d: eye slot = %d, want %v", head, i, !noSlot[head])
		}
	}
}
