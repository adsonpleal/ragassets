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
//   - 63 of the 84 sprites actually paint it, one or two pixels per image — the
//     iris pixel of each eye. 20 sprites never paint it (their eyes are drawn in
//     pure black and have no colour pixel to change), and one, male style 42, uses
//     the entry for a hair shade instead: 31-53 pixels per image, and the only
//     group whose head palettes dye that entry along with the hair.
//
// That outlier is why the slot is pixel-counted before it is believed: a real eye
// slot paints at most 2 pixels in an image, the hair-shade one at least 31, so a
// cap anywhere between the two separates them. Without it, asking for blue eyes
// speckles that head's hair blue.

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
// entry for it to still be read as an eye slot. See the measurements above: real
// eye slots stop at 2, the one impostor starts at 31.
const maxEyePixelsPerImage = 6

// eyeSlots memoises eyeSlot per head sprite name. The lookup decodes every image
// of the sprite, which is cheap but pointless to repeat: the answer is a property
// of the asset, and the assets are immutable for the life of the process (a patch
// cycle restarts the gateway).
var eyeSlots sync.Map // string -> int, -1 meaning "no eye slot"

// applyEyeColor repaints the head palette's eye entry with the requested colour.
//
// Only the head is touched: no body, weapon or headgear sprite carries an eye.
// A sprite with no eye slot — Doram heads hold the entry but never paint it,
// and male style 42 holds a hair shade there — is left exactly as it was, so the
// parameter is a silent no-op rather than an error. A client iterating heads
// should not have to know which ones have visible irises.
func applyEyeColor(req Request, head *sprite.Sprite, headName string) {
	if req.EyeColor == nil || head == nil || head.Spr == nil || headName == "" {
		return
	}
	if !resolve.IsPlayer(req.Job) {
		return
	}
	i, ok := eyeSlot(head.Spr, headName)
	if !ok {
		return
	}
	src := head.Palette
	if src == nil {
		src = head.Spr.Palette()
	}
	if i >= len(src) {
		return
	}
	out := make(roformat.Palette, len(src))
	copy(out, src)
	// Keep the entry's own alpha: the requested colour says what to paint, not
	// whether the pixel is drawn at all.
	c := *req.EyeColor
	c.A = src[i].A
	out[i] = c
	head.Palette = out
}

// eyeSlot locates the sprite's eye palette entry, by the colour the game paints
// irises with rather than by index, and only when the sprite uses it the way an
// eye slot is used.
func eyeSlot(spr *roformat.Spr, name string) (int, bool) {
	if v, ok := eyeSlots.Load(name); ok {
		i := v.(int)
		return i, i >= 0
	}
	i := findEyeSlot(spr)
	eyeSlots.Store(name, i)
	return i, i >= 0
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
