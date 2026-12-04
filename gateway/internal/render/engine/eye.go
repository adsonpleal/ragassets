package engine

// Eye colour — a fan-made addition, the same idea as the skin tone next door
// pointed at a different palette entry.
//
// Ragnarok Online has no eye-colour option: a character's eyes are painted into
// the head sprite's palette and every player wears the same ones. But they are
// painted into ONE entry, which is what makes replacing them possible at all.
//
// Measured over the 84 human head sprites the LATAM client ships (42 styles x 2
// sexes):
//
//   - every one of them holds 0x80a387 — a desaturated green, the eye colour the
//     game draws — at exactly one palette index (139, though this code finds it by
//     colour rather than trusting the number);
//   - the 756 head palettes (84 sprites x 9 hair dyes) leave that entry alone in
//     83 of the 84 style/sex groups, which is why recolouring it survives a hair
//     dye;
//   - 66 of the 84 sprites actually paint it, one pixel per iris and never more
//     than 2 in an image. 17 never paint it (their eyes are drawn in pure black
//     and have no colour pixel to change), and one, male style 42, uses the entry
//     for a hair shade instead: up to 53 pixels per image, and the only group
//     whose head palettes dye that entry along with the hair.
//
// That outlier is why the slot is pixel-counted before it is believed, and why
// the cap below sits between the two populations. Without it, asking for blue
// eyes speckles that head's hair blue. The census itself is the README's to
// keep; what matters here is that one entry exists, is found by colour, and is
// not believed past the cap.

import (
	"sync"

	"github.com/ragassets/gateway/internal/render/raster"
	"github.com/ragassets/gateway/internal/render/resolve"
	"github.com/ragassets/gateway/internal/render/roformat"
	"github.com/ragassets/gateway/internal/render/sprite"
)

// eyeSlotColor is the colour every human head sprite paints its irises with.
var eyeSlotColor = raster.Color{R: 0x80, G: 0xa3, B: 0x87, A: 0xFF}

// maxEyePixelsPerImage is the most pixels one image may paint with a candidate
// entry for it to still be read as an eye slot — comfortably above the 2 a real
// pair of irises needs and far below the impostor's 31. See above.
const maxEyePixelsPerImage = 6

// eyeSlots memoises eyeSlot per head sprite name. The lookup decodes every image
// of the sprite, which is cheap but pointless to repeat: the answer is a property
// of the asset, and the assets are immutable for the life of the process (a patch
// cycle restarts the gateway).
var eyeSlots sync.Map // string -> int, -1 meaning "no eye slot"

// applyEyeColor repaints the head palette's eye entry with the requested colour.
//
// Only the head is touched: no body, weapon or headgear sprite carries an eye.
// A head with no eye slot — male style 42, whose entry is a hair shade — is left
// exactly as it was, so the parameter is a silent no-op rather than an error. A
// client iterating heads should not have to know which ones have visible irises.
func applyEyeColor(req Request, head *sprite.Sprite, headName string) {
	if req.EyeColor == nil || head == nil || head.Spr == nil || headName == "" {
		return
	}
	// Doram is settled by job rather than by sprite: their heads do hold the
	// entry and simply never paint it, so recolouring it would be invisible —
	// but finding that out from the asset means decoding every one of its
	// images. applySkin draws the same line for the same reason.
	if !resolve.IsPlayer(req.Job) || resolve.IsDoram(req.Job) {
		return
	}
	i := eyeSlot(head.Spr, headName)
	if i < 0 {
		return
	}
	out := privatePalette(head.Palette, head.Spr.Palette())
	if i >= len(out) {
		return
	}
	// Keep the entry's own alpha: the requested colour says what to paint, not
	// whether the pixel is drawn at all.
	out[i] = req.EyeColor.WithAlpha(out[i].A)
	head.Palette = out
}

// eyeSlot locates the sprite's eye palette entry, by the colour the game paints
// irises with rather than by index, and only when the sprite uses it the way an
// eye slot is used. -1 means there is none to repaint.
func eyeSlot(spr *roformat.Spr, name string) int {
	if v, ok := eyeSlots.Load(name); ok {
		return v.(int)
	}
	i := findEyeSlot(spr)
	eyeSlots.Store(name, i)
	return i
}

func findEyeSlot(spr *roformat.Spr) int {
	pal := spr.Palette()
	found := -1
	for i, c := range pal {
		// Index 0 is the transparency key, whatever colour it holds.
		if i == 0 || c.R != eyeSlotColor.R || c.G != eyeSlotColor.G || c.B != eyeSlotColor.B {
			continue
		}
		if found >= 0 {
			return -1 // two candidates: nothing here is knowably the eyes
		}
		found = i
	}
	if found < 0 {
		return -1
	}
	for img := 0; img < spr.ImageCount(0); img++ {
		idx, _, _ := spr.DecodeIndices(img)
		n := 0
		for _, v := range idx {
			if int(v) == found {
				n++
			}
		}
		if n > maxEyePixelsPerImage {
			return -1 // painted far too widely to be an iris
		}
	}
	return found
}
