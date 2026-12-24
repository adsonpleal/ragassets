# Changelog

All notable changes to this project are documented here. The project deploys
continuously (no version tags), so entries are grouped by date.

**Entries are a record of what was true when they were written, not of what is
true now, and the architecture underneath them changed twice.** Anything dated
before **2026-09-08** describes production as a Cloudflare Worker over an R2
bucket, with a KV namespace and a wasm build of the renderer; all of that was
deleted that day. Anything before **2026-09-09** assumes the origin sits behind
a proxied (orange-clouded) record and is edge-cached; it is grey-clouded now, so
Cloudflare provides DNS for this host and nothing else. Measurements, cache-hit
rates and `CF-Cache-Status` observations in older entries were real when taken
and do not describe the system today. Check the date before trusting an entry;
`CLAUDE.md` and `README.md` describe the current state.

## 2026-12-23

### Added
- **Three more effect-only costumes are served**, so `/effects/index.json` goes
  from 27 to 30 items. `480298` was reported from the board as missing
  (`3hb9i6JokQtbY4tIdDVH`); the other two came out of checking its siblings.

  | item | resource | hat effect | bundle |
  |---|---|---|---|
  | `480298` [Visual] Aura das Maravilhas | `MCircle_Wonderland` | `HAT_EF_rabbit_aura` | `mcircle_wonderland` |
  | `20439` [Visual] Brilho do Sol | `새해의빛` | `HAT_EF_Glow_Of_New_Year` | `glowofnewyear` |
  | `5914` [Visual] Borboletas Douradas | `C나비의날갯짓` | `HAT_EF_Flutter_Butterfly` | `flutter_butterfly` |

  None of the three resource names leads to its effect: `MCircle_Wonderland` is
  neither an `efst_magiccircle*` nor the `efst_alice_tea` its sibling `410231`
  plays. The item → `HAT_EF_*` half comes from rAthena's `item_db_equip.yml`,
  whose `hateffect` script names the constant for each id, and the
  `HAT_EF_*` → `.str` half from this client's own `HatEffectInfo.lub`.

  Each was then checked against the item's collection artwork, which does not
  depend on rAthena being right. `480298`'s shows the bundle's own textures: the
  rabbit-face floor, the spade and diamond cards, the star, the carrot and the
  chocolate bar. `5914`'s is golden butterflies and `20439`'s a sun halo, as are
  theirs.

  **The effects have to be re-extracted on the box after this deploys**
  (`--effects`); the code alone publishes nothing.

## 2026-12-11

### Added
- **`/raw/patch.json`: the client patch the box is serving, as `{seq, updatedAt}`.**
  The patch cycle's position lived only in `/var/lib/ragassets/patch-state.json`,
  which nothing serves, so a sibling project could learn of a client update only
  by noticing that some other table had changed. `tools/patch-cycle.mjs` now
  writes `resources/raw/patch.json` whenever the state's `seq` differs from the
  one already published. That happens after the cycle has restarted the gateway,
  so by the time the file moves the patched assets are live. It goes out under
  the existing `/raw` policy (five minutes, then an ETag check), so polling it is
  cheap.

  `updatedAt` is when the box started serving that `seq`, not the state file's
  `updatedAt`, which also ticks on failed cycles and etag-only changes. The
  comparison runs on every poll, so the first poll after this deploys backfills
  the file from the current state; that one `updatedAt` is the backfill time.
  Writing the file is best-effort and never fails a cycle.

## 2026-12-03

### Added
- **`eyeColor`: the eyes can be recoloured, the same fan-made way the skin can.**
  Ragnarok Online has no eye-colour option — a character's irises are painted
  into the head sprite's palette, and every player wears the same ones. But they
  are painted into *one* entry, which is what makes replacing them possible:
  `/image?job=1&eyeColor=2f6fd0` renders blue eyes, in every frame, direction and
  animation at once, and touches nothing else. It combines freely with
  `skinTone`/`skinColor` and with a hair dye, since none of them claim that entry.

  The entry is found by colour, not by index. Measured over the 84 human head
  sprites this client ships (42 styles x 2 sexes): every one holds `0x80a387`, the
  desaturated green the game paints irises with, at exactly one index (139), and
  the 756 head palettes leave it alone in 83 of the 84 style/sex groups — which is
  why a hair dye does not wash the eye colour away.

  Three things the sweep turned up and the implementation has to live with. 17 of
  the 84 sprites never paint the entry at all (their eyes are drawn in pure
  black), so the parameter is simply invisible on those heads. Of the 66 that do,
  only head images 0-2 carry irises — the camera-facing frames of stand, walk and
  sit — so a character turned away, attacking or casting has no colour pixel to
  change. And male style 42 uses the entry for a *hair shade* — 31 to 53 pixels an image, against at most 2
  for a real iris, and the only group whose head palettes dye that entry along
  with the hair. A pixel cap (6 an image) tells the two apart, so that head comes
  back untouched rather than speckled with the requested colour. Doram heads hold
  the entry but never paint it, so they are skipped by job id — nothing happens
  there, and nothing errors.

## 2026-11-25

### Fixed
- **The blank sweep never looked at our own client, and the five it was blamed
  for are not blank.** `find-blank-visuals.mjs` renders every costume and keeps
  the ones that come back byte-identical to a bare character, but its query
  always carried an `origin` — and LATAM is not one the gateway accepts. Its
  tree is the gateway's own `resourceDir` rather than a mirror, so `origin=latam`
  answers 500 and a sprite override with no origin answers 400. Two thirds of
  the catalogue (1,170 of 1,762 rows) is `origin: latam`, and none of it had
  ever been swept. Those rows render from the bare view id, the way the app
  renders them, and that is the line that was missing. The sweep also read
  `.items` from a path that does not exist in this repository, so since the move
  to `paths.catalogue()` it crashed on its own default input; it now reads
  `costumes` (this pipeline's catalogue) or `items` (the app's build of it) and
  accepts either spelling of the kind.
- **19 of 1,762 are blank, up from 17 of 592.** The two new ones are both ours:
  garment `7` (`피아멧트의리본`, which no client names) and garment `100`
  (`C_Snow_Powder`), the `GARMENT_TEMPLATE_ONLY` row whose folder is all backpack
  leftovers and whose visual is a `.str` — the sweep finding it on its own is
  the check that it works. The other 1,168 LATAM rows draw. No previous verdict
  changed. 2,016 renders, zero errors.
- **A garment is the case a one-pose probe gets wrong.** It is worn on the back,
  so facing south the body hides it: the five LATAM backpacks (views 22, 26, 59,
  81, 119 — `EXE_Backpack`, `BlackCatBag`, `C_Soldier_Backpack`,
  `C_BlackBear_Back_TW`, `C_School_Bag_PU`) render byte-identical to the bare
  character standing and are unmistakable from behind. A consumer's own
  single-pose check called all five dead and was about to ship that as a warning
  to its users. The ten-pose ladder this sweep has always used settles every one
  of them, and the README now says why a garment needs it.

## 2026-11-23 (segunda entrada)

### Changed
- **`icons-plan.tsv` regerado do catálogo de 1.762 fantasias: 1.275 → 3.378
  ícones.** O plano anterior nasceu do catálogo de 663, antes de a stage 5
  publicar as 1.099 views que a nossa própria árvore já desenha. Nada no código
  precisou mudar: `iconName()` vai do nome do sprite direto ao BMP, sem passar
  por item id, e o ícone pode vir de qualquer cliente que o tenha — exatamente o
  que as 305 views sem id LATAM precisavam.

  O plano é superconjunto estrito do antigo: comparado por `kind` + sprite
  normalizado, **2.103 ícones novos e nenhum perdido**. (Comparar pelo path cru
  acusa 53 saídas falsas, porque o path carrega o case do archive escolhido:
  `C_Guardian_Butterwing.bmp` num cliente e `c_guardian_butterwing.bmp` noutro.)

  Buscado e publicado: 1.350 BMP de 371 patches em 655 requisições, 37,0 MB
  transferidos, 2.028 já no espelho. A árvore vai de 1.275 para **3.378 PNG**
  (1.689 `item` + 1.689 `collection`, 25 MB), cobrindo **1.691 dos 1.746 sprites
  distintos (96,8%)**. Por origem:
  `{iro:1252, krozero:685, jro:576, twro:413, kro:171, thro:126, twrozero:109, latam:46}`.

  Os 55 sprites restantes não têm o BMP em cliente nenhum e seguem 404 de
  propósito — o consumidor já cai no thumbnail renderizado, e um placeholder
  seria uma imagem que se diz a fantasia.

### Measured
- **O fetch de ícones é retomável, e precisa ser.** A primeira passada morreu em
  44 dos 371 patches num range de `ropatch.gnjoy.in.th` que falhou três vezes
  com `terminated`. Como os BMP vão para o espelho antes da conversão, e a
  conversão só roda no fim, a segunda tentativa pulou 2.028 arquivos já em disco
  e completou. Rode num laço de retomada, não numa passada só.
- **O gateway não precisa de restart para ver ícone novo.** `handleCostumeIcon`
  faz `os.Open` por request, sem índice de diretório em cache — ao contrário do
  store de efeito, que indexa a pasta uma vez e por isso obriga o restart do
  ciclo de patch.

## 2026-11-23

### Added
- **The item table can name a view the sprite tables never did.** jRO's
  `AccessoryId` declares `acc:881`, `acc:883` and `acc:1074`, and no client's
  `AccName` names them — not jRO's own — so the shortlist carried three needed
  views with no sprite name, which is a view the planner cannot build a target
  for. Five item tables carried the whole answer: item 18742, `ClassNum` 881,
  resource `달과별의장식`, equip position mid, "Luar de Cristal" in our own
  client, the costume flag set on twRO and thRO, and the art sitting in iRO's
  and jRO's patches under `악세사리/남/남_달과별의장식.spr`. Stage 2 now places
  an item with a `ClassNum` whose resource is in neither sprite table by its
  **equip position** — garment is a robe, top/mid/low a headgear, a weapon has
  neither and stays out — and writes the row with `source=item`, as long as the
  sprite table does not already carry that view id. Across the five clients
  with an item table that places 78 headgear and 7 garment views, of which 4 are
  views nothing else named (the three above and thRO's `acc:2830
  _Primordial_Weapons`).

### Fixed
- **An effect costume is no longer thrown away for having no sprite.** The
  `.str` work shipped yesterday found the files and the plan still came out
  unchanged, because `originCanDraw` — the test that stops the planner fetching
  a costume the catalogue would reject — required a `.spr`, and a costume whose
  whole visual is a `.str` animation has none. It dropped the whole candidate
  group, effect files included, so the plan reported those views as carried by
  no archive at all. A `.str` now counts as artwork in both namespaces, in the
  planner and in `costumeDraws`/`treeProbe`/`originsFromPaths` on the catalogue
  side, which have to agree or the plan promises what the catalogue rejects.

- **An effect folder is not always prefixed.** `robe:94 C_Rotating_Gears` ("Capa
  de Engrenagens") keeps its animation in `/texture/effect/C_Rotating_Gears/`,
  with no `efst_`, in four clients. `effectFolders` asks for three names per
  sprite — `efst_<sprite>`, `efst_<sprite minus c_>` and `<sprite>` — and the
  stripped form is deliberately never tried unprefixed, because
  `/texture/effect/` is the game's whole effect library where a name like
  `fire` is somebody else's folder. The planner's cheap gate widens from
  `/texture/effect/efst_` to `/texture/effect/` to let the unprefixed form
  through: ~57k more rows past the gate across eight clients, where the gate is
  the cheap test and the targets decide.

- Yesterday's note that seven of the nine effect costumes are "filed under a
  name their sprite does not give" was wrong. `efst_C_Astra_Blessing` (with
  `astra.str`) and `efst_C_Fluttering_Haze` are exactly `efst_` + the sprite
  name, in six clients each, and matched from the day the target was added; what
  kept them out was the `.spr` requirement above. Corrected in the code and in
  the README.

### Measured
- **What a kRO `.gsf` payload looks like, and why it still does not extract.**
  Nine of the costumes the Divine-Pride audit wants exist in no readable archive
  — the kROM Guerrero / Hanom / Tatsi / Sirena / Diosa / Bluehole set, all of it
  inside `2026-07-29_live_data_3258_3264_*.gsf`, a GRF **0x300** "Event Horizon"
  archive that lists fine and is recorded `blocked`. Measured on that archive
  (13.5 MB, 1,515 entries): every entry carries flags `0x80` and no `FILE` bit;
  `compSize == compSizeAligned` throughout; spans are contiguous from offset 0,
  so the data base is `0x2e` as in v0x200; and every payload opens with a 4-byte
  header, `01 01 00 00` or `01 02 00 00`. What follows is 7.83 bits/byte and is
  not zlib, raw deflate, gzip, brotli, zstd or an LZMA2 chunk, with or without
  those 4 bytes, at either base, and neither GRF DES pass followed by inflate
  produces anything. The method byte is the thing to attack next, against the
  client binary rather than by guessing. Written down above `parseFileTableV2`
  in `extract-grf.mjs`.

- **`acc:732` "Bone Hat" stays out on purpose.** Divine-Pride lists it as a
  costume (item 19820); all five item tables we can read say `costume=false`,
  iRO names it "C Bone Hat", and the item carries no equip position at all. The
  shortlist follows the clients, so the view counts as ordinary equipment and
  `--include-equipment` is the way to fetch it.

## 2026-11-22

### Added
- **The multi-server catalogue publishes the costumes we already draw.** Stage 5
  listed a costume only when its art was in a mirror, and stage 4 deliberately
  never fetches a view our own instance draws — there is nothing to download.
  Having nothing to download meant having no plan row, and stage 5 reads the
  plan, so the costumes that cost nothing were the ones it could never publish.
  `foreign-costumes.json` goes from **663 to 1,762**: 663 from the mirror and
  **1,099 from our own tree**, 788 of them with a costume flag, a name and a
  slot. They carry `local: true` and render by view id with no `origin`/`sprite`
  override, because the view id means the right thing in our own table — which
  is what the render probe measures. `--no-local` leaves them out.

- **Every catalogue row now carries the `costume` flag** a client ships, because
  the second source needs it: a view we draw can be ordinary equipment our own
  client happens to define (`acc:11` is the Biretta), and only the flag says so.
  Absent, not false, where no client that has the view ships one.

- **The plan can reach a `.str` effect folder**, which took two fixes rather
  than one. A costume whose whole visual is a `.str` animation was unfetchable:
  `spriteTargets` reaches `/sprite/이팩트/`, where sprite-shaped effects live,
  and nothing reached `/texture/effect/efst_<sprite>/`, where a `.str` and its
  textures do — and `resolveOrigin`'s cheap gate was `/sprite/`, so adding the
  target alone changed nothing. A plan over all eight clients had **4 effect
  files, 1.2 MB, not one `.str`**; it now has **407 files, 55.6 MB, 18 `.str`
  across 19 views**, for 2 more patches. The new gate is narrow on purpose:
  `/texture/effect/` is 26,501 rows in iRO's index, `/texture/effect/efst_` is
  1,798. `effectTargets` adds the folder in both namespaces, under the sprite's
  name and under the same name without its `c_` prefix — a costume and the hat
  it copies share one effect folder, named after whichever came first. Measured
  over the shortlist's
  3,242 sprite names: 40 folders by the exact name, 46 with the variant, 120 MB.
  The variant steals nothing: of the 39 folders claimed by more than one sprite
  name, the 5 claimed by an exact and a stripped name are all the base/costume
  pair of the same hat.

  It reaches **2 of the 9** effect costumes the Divine-Pride audit found. The
  other 7 are filed under a name their sprite does not give — `resources/effects/`
  already holds a `gold_shower` and a `time_accessory` that look like two of
  them — and our own are mapped to those names by hand in
  `resources/effects/index.json`. That is a mapping, not a path shape, and
  nothing here reads the client's own effect table yet.

### Fixed
- **The slot index read Portuguese and Chinese only.** iRO writes `Position :` /
  `Location :` and thRO writes `ตำแหน่ง :`, and **both put the value in
  English** — so this did not miss a few odd items, it missed two whole clients,
  1,906 + 2,457 position lines in iRO and 3,169 in thRO. On top of that
  `slotindex.mjs` asked for `iteminfo_new.lub` by filename, so iRO's table
  (`itemInfo.lub`) was never a slot source at all. The index goes from 2,753 to
  **2,928** (kind, view) pairs with a position. Checked against Divine-Pride's
  `equipLocation`: of the 1,805 views it is unanimous about, the new value is
  right on 82 and the old one on 4.

- **A slot names a position, not a sprite table.** The Costume Whisper Candy
  Pouch equips in the garment position while its sprite is in the accessory
  table of all eight clients, so keying its slot row by the slot made
  `robe:2579` — a key no client defines and no consumer can join against, which
  left a costume whose position *had* been read arriving with none. `tableFor`
  gives way only when the slot's table defines the view nowhere and the other
  one does: 14 items, 3 keys, the same three the app marks with `viewKind`.
  Reported by a player, who counted 19 costumes shown in the wrong slot.

## 2026-11-20

### Added
- **The render probe lives here now**, as `cli.mjs renderable`. It writes
  `app/renderable.tsv` — the file stage 3 has always read to decide what LATAM
  already draws — and until today its *producer* was a script in the app's
  repository. Re-running it after a resolver rebake is a ragassets maintenance
  operation, so it needed a checkout of the consumer to perform. Adopted from
  the app repo's `tools/explore/`, which is being deleted.

  It asks `/image` for a bare `headgear=<view>` with **no sprite name**, because
  that is the question: a view id the resolver cannot map renders the character
  with no headgear, byte for byte the same PNG as asking for no headgear at all,
  so neither the status code nor the content type can be read for an answer.

- **`diff-catalogues.mjs`**, likewise adopted: does a view id mean the same
  sprite on two servers? Re-measured all seven origins against LATAM, and the
  answer that shaped the catalogue holds — six agree on every shared accessory
  view id, and **jRO disagrees on 2** (`_C_L_Knitting_Low_Twin` at 2007,
  `_C_CLB_DT_TS_Hood` at 2696) plus one garment. Two is enough: a bare view id
  from another server is not safe, which is why the catalogue publishes
  `<view>:<sprite>`. It now reads this pipeline's own `catalog/<origin>/*.tsv`
  through `store.mjs`, so the usual invocation is two origin ids and no paths.

### Fixed
- **`diff-catalogues` counted a missing sprite name as a disagreement.** jRO
  read as 3 accessory conflicts where this repo has always recorded 2; the third
  is view 880, which LATAM calls `_1` and jRO's table leaves blank. Both facts
  are worth reporting and they are not the same fact, so they are now two
  separate counts. This reconciles the tool with the number the design notes
  carry.
- **The renderable probe inherited a one-pose verdict**, which cannot
  distinguish "the resolver has never heard of this view id" from "this sprite
  defines no frames that early" — and only the first means the art is missing.
  `find-blank-visuals.mjs` had already paid for that lesson in this repo: asking
  the standing pose alone accused 47 costumes of being blank and five of them
  draw once the character moves. The probe now escalates through the same ten
  poses. On 400 LATAM views it changed no verdict (3 blank, all blank in all ten
  poses) and cost 27 extra renders, so this is insurance rather than a measured
  fix — but the failure it insures against is documented, in this directory.

### Notes
- The bare-character comparison, the pose ladder, the retry policy and the
  concurrency pool are now in **`renderprobe.mjs`**, shared by both probes
  rather than written twice. The duplication is how the one-pose bug survived in
  one copy while the other had been fixed.
- `find-blank-visuals.mjs` no longer defaults its input to the *app's*
  `public/db/foreign-costumes.json`, a path that does not exist in this
  repository; it reads the pipeline's own published catalogue, with `--items`
  for the app's copy. It also now fails on an unreachable probe instead of
  returning a shorter list, since its output deletes tiles from the consumer's
  catalogue.
- `store.mjs` claimed `renderable.tsv` was "the app's and not this pipeline's".
  It never was: it describes our renderer. `costumes.json` beside it genuinely
  is the consumer's, and still is.
- Two other tools from that folder are being deleted rather than adopted, and
  nothing here replaces them: `grf-remote-list.mjs` is superseded by `grf.mjs`
  plus `net.mjs`, and `gsf-extract.mjs` was a one-shot whose finding (kRO's
  `flags=0x80` entries are plain deflate) is already in `grf.mjs`.
- Still not probed: **garment view ids.** `renderable.tsv` is accessory-only,
  because the probe drives `headgear=` and stage 3 reads every row as an
  accessory view. `/image` takes `garment=` too, so this is a column and a
  reader change, not a new technique — left alone rather than bundled into an
  adoption commit that changes a format stage 3 depends on.

## 2026-11-19 (4)

### Fixed
- **iRO's item names were ten years out of date, and that was our bug.** iRO
  stopped patching `data/idnum2itemdisplaynametable.txt` on **2016-12-01** (seq
  3009, against seq 5707 at the head of its index). Its current table is
  `System/itemInfo.lub` — 10.3 MB, 20,046 items, **19,763 display names** —
  which every other client spells `iteminfo_new.lub`, and that was the only name
  stage 2 looked for.

  The evidence was already in `index/iro/rgz.tsv.probe`: **36 archives probed,
  96 MB downloaded, `system/iteminfo.lub` recorded inside 33 of them.** The
  probe found the file 33 times and discarded it 33 times on a string compare.
  Re-reading it cost no new bandwidth — every archive was still in `cache/iro`.

  `ITEM_INFO_FILES` in `iteminfo.mjs` is now the one list of names this file can
  have, used by the stage-1 wanted table, `findExtracted` and `findInRgz`. Where
  a client ships both spellings the preferred one wins by candidate order rather
  than by whichever the directory walk reached first.

- **The underscore transform could have been applied to iRO's modern names.**
  `clientnames.mjs` decided it by whether the origin had
  `idnum2itemdisplaynametable.txt` on disk, and iRO has both that file and the
  current lub. It now asks whether a modern table is present, which is what
  stage 2 actually prefers. Nothing published was affected — this is the trap
  closing before it fired.

- **Four more jRO rows were naming the base item.** The `costume` flag is pooled
  across every readable item table, so iRO's 2,363 flags sharpened the tie-break
  for another client: `_오크히어로투구` 5094 → **20385**, `_아프로가발` 5258 →
  **400132**, `_C_Sakura_Witch_Hat_W` 400721 → **400898**, and
  `_C_Elegant_Wave` 20476 → **31944**, which had been showing jRO's
  「レンタル衣装」 *rental* costume rather than the permanent one.

### Added
- **iRO names 420 of the 663 costumes, against 99 before**, and resolves 421
  item ids against 100. 321 rows gain an iRO name and none loses one.
  `withNames` 624 → **630**, `withIds` 628 → **634**, 663 rows unchanged,
  `origins` untouched. The file grew from 376,202 to 397,706 bytes.

  **English coverage is now 464 of 663**, from 99 two changes ago: thRO added
  237 iRO could not name, and iRO's own current table added 321. Rows with no
  name from any client fall from 58 to 33.

  29 iRO names changed. 18 are iRO rewording the same item — 14 of those only
  drop the colon, `Costume: Fillet` → `Costume Fillet`, which is iRO's own
  change of style between the 2016 `.txt` and the current lub. The other 11
  replace the base item with the costume: `Unicorn Horn` → `Costume Unicorn
  Horn`, `Panda Hat` → `Costume Panda Hat`, and `Surprised Mask` → `Costume
  Goblin Mask`, which was not even the same hat.

### Notes
- `docs/per-client-names.md` now carries all three measurements and marks which
  of its own conclusions were superseded. The claim it made at first — that the
  English gap "is not closeable from these clients" — was wrong twice over: a
  seventh client had an English table, and iRO's own was being read from a 2016
  file.
- **Slots are deliberately not touched.** `slotindex.mjs` also matches
  `iteminfo_new.lub` by name, so iRO's table does not feed it and
  `counts.perSlot` is unchanged. Slots decide whether the app can show a costume
  at all, so re-deriving them is its own measurement rather than a side effect
  of this one.
- Published by `scp` as before; `resources/` is gitignored on the box and the
  deploy does not carry it. sha256
  `6f4785bce0b8039f8ec944767e055d754cfa7d482dfd6049e11185b3903fe5a7`, verified
  byte-identical over the public URL. Nothing here needed root.

## 2026-11-19 (3)

### Added
- **thRO is a seventh origin**, and it turned out to be the English name source
  this pipeline has been missing. `thro` keys are live in
  `/raw/foreign-costumes.json`: **316 names, 316 ids**, and `thro` in `origins`
  on 236 rows. `withNames` went 605 → **624**, `withIds` 610 → **628**, the row
  count stays 663, and the file grew from 350,589 to 376,202 bytes.

  **Its item table is English, not Thai.** 18,843 of its 18,889 names are pure
  ASCII and 28 carry any Thai script (local produce, Ayothaya fishing gear). It
  names 237 costumes iRO cannot, so an English-first consumer goes from **99 to
  336 of 663**, and 19 rows that had no name from any client now have one. The
  `windows-874` encoding on the origin entry stays — those 28 names need it.

  `docs/per-client-names.md` said the English gap was "not closeable from these
  clients". That was true of the six it measured and wrong about the world; the
  document now carries both measurements and the correction.

### Fixed
- **Four already-published rows were naming the base item, not the costume.**
  thRO ships the fourth readable `iteminfo_new.lub` and the only one that knows
  items 19619, 410368, 410508 and 480591, all flagged `costume`, so the
  costume-over-base tie-break could finally resolve them: iRO's `_커세어` went
  from "Corsair" (5019) to **"Costume: Corsair" (19619)**, and three jRO rows
  gained their 「衣装」 prefix and the matching id. This is the base-vs-costume
  confusion the `ids` work warned about, fixed in two *other* clients' names by
  adding a third.

### Notes
- **It adds almost no views, and that is the point of recording it.** 2
  accessory views LATAM lacks (one already a catalogue row), 0 garments. Its
  view numbering agrees with ours perfectly — 2,763 shared accessory views and
  all 308 garments, zero disagreements, where jRO disagrees on 3. Index cost:
  1,997 live archives, 1,022 listed, 934 `.rgz`, **0 blocked** (no v0x300),
  27.2 MB read, 336,489 paths. 41 archives failed on transient network errors
  and are in the ledger, so a re-run retries only those.
- `origins` gains `thro` on 236 rows, not the 582 its *view* table would
  suggest: 236 is counted from the path index, which is what
  `originsFromPaths` exists for.
- **19 headgear and 10 garment sprites that no other origin ships** have a view
  id in thRO's table and are not in the catalogue — RWC/RTC tournament crowns,
  `_c_mask_of_ifrit`, the `_rtc2021_reward_*_th` set. Nothing was fetched for
  them; adding them is a separate job (stage 3/4 plus icons).
- `name` and `nameOrigin` are untouched. They come from the shortlist, not from
  this join, so the 19 newly-named rows still read `name: null`; a consumer
  that wants best-available reads `names`. Changing that means re-running stage
  3, which re-fetches from seven CDNs.
- The published file went up by `scp`, as before — `resources/` is gitignored on
  the box and the deploy does not carry it. sha256
  `1f99197a07ebd4c4b5056e12e87807efb2e6e62eacc5fa0762dab3eafebb4141`.

## 2026-11-19 (2)

### Added
- **`/raw/foreign-costumes.json` now carries `ids`** — each client's real item
  id for the costume, keyed by origin like `names`. This is what an item
  database can be linked by: the consuming app's own id is synthetic (a base
  plus the view id) and exists in no client's table, so every such link was a
  guaranteed 404 and the app suppressed it. 610 of the 663 rows have an id,
  which is wider than `names`' 605 because a client can know an item without
  naming it.

  Where a client appears in both fields the published id is **the one that very
  name was read from**, so the two can never describe different items. The
  AegisName could not do this job: searching divine-pride for `Bird_Nest_Hat`
  returns 5183 and 20265, the ordinary hat and the costume, with nothing saying
  which was meant.

  **The clients disagree on 112 of the 407 rows that several of them know, and
  that is mostly correct rather than a bug.** 55 genuinely diverge — twRO gives
  `_Low_Pony_BU` the id 31341 where jRO and LATAM use 31218, and both resolve to
  "Costume: Low Pony (Blue)". The other 57 are the costume-vs-base split: a
  shared id exists but for 51 of them it is the *base* item, so collapsing to it
  would link the ordinary hat. Each client's answer is therefore published as
  its own. A consumer wanting one link should take the highest id in the object,
  which is the costume item for 479 of the 489 rows where one exists (98.0%).

  Verified by fetching: 15882 → Rhythm Hairband, 20203 → Costume: Bandana,
  20073 → Costume: Hair Band, 400311 → Costume: Helmet of Light and Darkness,
  31218 and 31341 → Costume: Low Pony (Blue). All six are the right costume.

  `names` is untouched: regenerating proved zero rows differ outside the new
  field.

## 2026-11-19

### Added
- **`/raw/foreign-costumes.json` now carries `names`** — what *every* client
  calls each costume, keyed by origin, so a consumer picks the language instead
  of inheriting the one this pipeline chose for `name`. 605 of the 663 rows
  have it and 390 have a name from more than one client. `name` and
  `nameOrigin` are unchanged, so nothing that reads them breaks. The file grew
  from 223,657 to 302,048 bytes.

  The join is by **resource name, not view id**: `items.tsv` maps item id →
  resource name, a costume's resource name is its sprite, and `names.tsv` turns
  the id into that client's display name. New module
  `tools/multiserver/clientnames.mjs`.

  Two properties worth knowing before consuming it, both measured in
  `docs/per-client-names.md`:

  - **Display-ready.** `idnum2itemdisplaynametable.txt` stores names
    underscore-joined (`19507#Costume:_Shining_Sun#`) and the client spaces them
    when it draws; 7,379 of iRO's 8,367 names carry an underscore against 132
    carrying a space. That transform is applied per client, decided by whether
    that client was actually read through that file rather than by a hardcoded
    list.
  - **Marker-intact.** `(服飾)`, `[衣装]`, `Costume:` and `[Visual]` are
    published verbatim. 465 rows carry a marker on *every* name they have, so
    for those it is the only thing separating the costume from the base item of
    the same name; stripping upstream would be lossy and irreversible.

  A client with no table is **absent from the object, not empty**: `krozero`
  never appears, because kRO Zero ships no item table and no name table at all,
  which is a different fact from having no name for a given costume.

  The finding that shaped the consumer's ordering: **iRO is the scarcest namer,
  not the richest.** It supplies the art for 231 costumes and names 99, so an
  English-first picker yields English on 99 rows and Japanese on 366. No second
  English source exists among the six clients.

## 2026-11-18 (4)

### Added
- **The multi-server extraction pipeline lives here now** — `tools/multiserver/`,
  the six stages that index all seven official patch servers, read each client's
  own name tables, decide which archive every wanted sprite is cheapest to pull
  from, and read it out by byte range without downloading the patch. It arrived
  from the consuming app, where it had grown its own copies of three things this
  repo already owns. Those copies are gone, which was the point of the move:

  | Was a second copy | Is now an import |
  |---|---|
  | its own v2 GRF file-table parser | `parseFileTableV2`, split out of the fd reader for this |
  | `decodeName` over the v1 table | `decodeClientString` / `fileTableLayout` / `parseFileTableV1` |
  | `lua51.mjs`, 123 lines of Lua 5.1 undumper | `runChunk` / `runChunkInto` / `LuaTable` |
  | `extractor.mjs`, a dynamic import of a machine path in `EXTRACT_GRF` | `import … from "../../extract-grf.mjs"` |
  | its own patch-list parser | `parsePatchList` from `tools/patchlist.mjs`, now the superset both need |
  | a hand-rolled BMP reader | `bmpToPng`, the same magenta keying the LATAM icons get |

  Swapping the Lua interpreter was the one merge worth proving rather than
  assuming, so it was: the VM here reproduces **every row** of all seven
  clients' accessory, robe and aegis-name tables — 0 differences. Getting there
  found a real decoder bug on the way (see Fixed).

  `net.mjs` and `ranges.mjs` stay the pipeline's own on purpose. This repo's only
  downloader is a bare `fetch` in `apply-patches.mjs` with no rate limiter, no
  range reads, no FTP and no retry, so merging them would mean growing that file
  into this one rather than reusing anything.

  The catalogue publishes the way every other table here does:
  `publishable --out "$RAW_DIR"` writes `foreign-costumes.json`, and
  `/raw/{name}.json` already accepts that name, so it is served at
  `/raw/foreign-costumes.json` with **no gateway change** — under the
  revalidating policy, since these tables are rewritten in place after a client
  update. 663 costumes, 17 of them flagged `blank: true` because they render
  nothing at all.

  What did **not** come across is `export-app-catalogue.mjs`: it mints synthetic
  ids off a `FOREIGN_ID_BASE`, lowercases sprites for its own URLs and maps slots
  to its own vocabulary. Those are the consumer's conventions. Everything
  upstream of it is extraction, and that is the boundary.

- **`/icons/costume?sprite=<name>` — the inventory picture of a foreign
  costume.** `extract-grf.mjs --icons` goes item id → the item's
  `identifiedResourceName` → `data/texture/유저인터페이스/item/<res>.bmp` →
  `<out>/item/<id>.png`, and none of that chain crosses the border: a foreign
  costume has no item id here, and kRO Zero publishes no item table at all.

  It needs none. `identifiedResourceName` **is** the accessory sprite name — the
  premise `resolveView` already rests on — so the catalogue's sprite name goes
  straight to the BMP with the client's leading underscore stripped. Both sizes,
  `item/` (~24x24) and `collection/` (~75x100), through this repo's own
  `bmpToPng`, so the foreign tree and the LATAM one cannot drift apart.

  **Keyed by sprite name, with no origin dimension** — deliberately unlike the
  sprites, which are stored one tree per origin with each costume pinned to one.
  Both reasons that rule exists there are absent here. A costume's `.spr` and
  `.act` must come from one client because 282 `.act` files differ between
  clients; an icon is one standalone BMP with no companion to disagree with. And
  asking each costume's own tree for its icon finds 556 of 663 (83.9%) where
  asking every client finds 637 (96.1%) — the missing 12% are costumes whose art
  was cheapest to fetch from a client that ships no icon for it, which says
  nothing about the icon. Provenance is kept instead of imposed:
  `icons-plan.tsv` and the tree's `manifest.json` each record which client every
  picture came from.

  The route is query-shaped because the key is a client resource name and those
  are Korean or Chinese far more often than not (`_두건`, `_c7학년풍선`), which
  the path form's `^[a-z0-9_]+\.png$` cannot spell — the same reason
  `/effect/sound?file=` and `headgearSprite=` are query-shaped. Names run through
  the same `cleanSpriteName` that guards the render parameters, so the traversal
  surface is the one already tested. `/icons/item/<id>.png` is untouched, and
  `kind` defaults to the inventory icon. The 25 costumes with neither size in any
  client are a **404 on purpose**: the consumer already falls back to a rendered
  thumbnail, and a placeholder would be a picture claiming to be the costume.

### Fixed
- **A resource name that is valid UTF-8 by accident was decoded as UTF-8, and
  came out as the wrong name.** `decodeClientString` tries UTF-8 first, which is
  right for a *display* name — those are per-server, and some clients do ship
  UTF-8. A **resource** name is not per-server: it is a path inside a GRF, and
  those are EUC-KR in every client, including the Latin-script ones. The two
  readings collide. `캡` is `C4 B8` in EUC-KR, which is also a well-formed UTF-8
  sequence for `ĸ` (U+0138), so the name table's `_캡` read as `_ĸ` — a name no
  file is called, and a silent miss rather than an error.

  `decodeTableString` is the resource-name decoder: EUC-KR first, CP1252 only
  when the bytes read as plausible Latin text, UTF-8 last. The tie-break has to
  be "is the Latin reading plausible text?" and not "is there Hangul?", because
  iRO ships `C_Ｇhostring_Tall_Hat` with a fullwidth `Ｇ` (EUC-KR `A3 C7`), which
  is all-ASCII apart from that one character and reads as `£Ç` in CP1252 — not
  text, so the EUC-KR reading wins. With it, the Lua VM reproduces all seven
  clients' tables exactly.

  **`buildViewResolver` in `extract-grf.mjs` has the same latent bug and is
  deliberately left alone here.** It reads the LATAM client's accessory table
  through `decodeClientString`, so a LATAM name shaped like `_캡` would resolve
  wrong there too. Changing it moves the baked resolver tables and therefore
  render output, and `CLAUDE.md` is explicit that anything which could move those
  bytes needs comparing against production by hand. That comparison is not part
  of this change.

## 2026-11-18 (3)

### Added
- **`/image` can render a costume from another official server**, via two new
  parameters: `origin=<id>` picks which client's asset tree to read, and
  `headgearSprite=<viewID>:<name>` / `garmentSprite=<viewID>:<name>` say what
  the sprite is called in it. `/gif` takes them too.

  The names are in the request because **a view id is not a costume** — it is
  one client's index into its own name table. Asking this client for a foreign
  id fails in two ways, and both are silent. Usually the id is simply absent
  and the renderer draws the character with no hat: a 200, a valid PNG, the
  right character, no costume, and nothing downstream can tell that apart from
  a request that asked for nothing. Measured against production before this
  change, `/image?job=0&headgear=2904` came back **byte-identical** to the same
  URL with no `headgear` at all. Sometimes the id is present and means a
  different hat here (view 2696 is one), and then the renderer draws that one
  instead — which is worse, because the picture looks right.

  Trees live beside the mirror, one directory per origin (`FOREIGN_DIR`,
  `/home/ubuntu/ragassets/mirror-foreign` on the box), and are read *in front
  of* it rather than instead of it: a foreign costume takes its hat from its own
  client and its body, head and palettes from ours. They are not merged into
  `mirror/` because the same resource key names different art in different
  clients — the LATAM `남_두건` and the kRO Zero one are both real files and not
  the same picture, so merging would overwrite one with the other.

  `origin` takes a list, up to four — a character wears three headgears and a
  garment, and a hat from one server with a cape from another is an ordinary
  thing to want. The trees are layered in the order given.

  One `Engine` per origin *combination*, built on first use and capped at eight
  resident, because a `Manager` caches by resource key: two origins sharing a
  cache would serve whichever `남_두건` was read first to both. Their cache
  budgets are much smaller than the default tree's (12/6 MiB against 96/48), so
  even a full set of resident engines fits `GOMEMLIMIT=500MiB` beside the main
  one.

  Verified end to end against a local gateway over the six extracted trees: one
  costume per origin, **6 of 6 drawn**, plus a jRO hat and an iRO garment on one
  character — each compared pixel-wise against the same character with no
  costume, not against a status code.

## 2026-11-18 (2)

### Fixed
- **GRF v0x103 was read by the wrong file-table reader, and every name came out
  as garbage.** 0x103 had its own reader, which expects unencrypted names in the
  table. iRO and jRO — the only two clients that ship 0x103 — encrypt names
  exactly as v1 does, so `--list` printed things like
  `RBÅ£W'RvrR&£BFPUD` instead of `data\idnum2itemdesctable.txt`, and even the
  flags byte was mis-parsed (`0x1` where the entry is `0x3`). An `--extract` of
  any of those patches wrote files under unusable names. 0x103 now routes to the
  v1 reader, which decrypts.
- **The evidence.** 2,554 archives across the two patch histories report 0x103
  (iRO 752, jRO 1,802), together 302,317 table entries, **none of them empty**,
  parsed with the v1 layout and every sampled file decoding through
  `decodeSprFrames`/`parseActFrames`. Reproduced before and after on two real
  archives, one per client. 0x102 is unaffected (verified against a LATAM patch
  of 25,498 files).
- **This is the same bug 0x101 had**, pointing the other way: 0x101 used to be
  routed to the 0x103 reader and was moved to v1. The dispatch had no test, so
  the second half of it stayed wrong.

### Added
- **`fileTableLayout(version)`**, exported — the version → layout dispatch, in
  one place. A second tool that reads a file table (one reading it over the
  network, from a server it cannot open locally) has to agree with this file, and
  without an export it agrees by being a copy. Three tests pin the mapping,
  including that an unknown version returns `null` rather than a guess.

### Removed
- `readFileTableV103`, which nothing routes to any more. No archive in evidence
  needs it: what it did was the bug above.

## 2026-11-18

### Added
- **`grfEntrySpan(entry)` and `decodeGrfEntry(raw, entry)`**, exported — the two
  halves `readGrfEntry` was. A GRF entry carries its own offset and compressed
  length, so where the bytes come from and what they mean are separable
  concerns: `grfEntrySpan` says where one file sits in the archive, and
  `decodeGrfEntry` turns that span into real bytes (DES pass, then inflate
  unless stored). `readGrfEntry` is now those two calls and behaves exactly as
  before.
- **What needed it.** A caller that does *not* have the archive can now read one
  file out of it over HTTP with a range request. Reading 70,989 sprites out of
  215 Gravity patches took **499 requests and 577 MB** this way, against roughly
  11 GB to download the same patches whole — the sprites wanted are a few
  hundred KB of a 2–292 MB patch. The caller is a costume-extraction pipeline
  outside this repo; nothing here changes behaviour.
- **A directory entry decodes to zero bytes, and that is now said out loud.** A
  file table lists directories alongside files, told apart only by flag
  `0x01`. Writing one puts an empty file where a directory has to go, and the
  next real entry under it fails to `mkdir`. `decodeGrfEntry` returns an empty
  array for them, as `readGrfEntry` always did; the comment is there because a
  range-reading caller has to filter them itself.
- **`--prune-robes --min-folders <n>`** lowers the "shared by how many folders"
  threshold from the default 10, and `buildRobeIndex` takes it as an option.
  Without it, `--prune-robes` on a **partial** robe tree finds nothing and says
  nothing: the threshold is absolute, so a tree holding 9 robe folders never
  reaches 10 and every backpack leftover survives. Validated before shipping —
  on a 9-folder subset the 8 hashes a lowered threshold flags were checked
  against the already-pruned production tree, and **8 of 8 are absent there**,
  so all 8 are genuine leftovers rather than art that merely repeats. Pruning
  that subset removed 1,119 files from 9 folders. The usage text warns to
  validate before deleting with a lower threshold, because the lower it goes the
  easier it is to delete art that only happens to repeat.

## 2026-11-14

### Added
- **`/effect/model?file=<name>`** — one `.rsm`/`.rsm2` model out of
  `data/model/`, served raw as `application/octet-stream`. Models could only
  reach a consumer through a map's `manifest.json` before this, which lists the
  models *that map places*; nothing names a model that belongs to no map, and
  `/effect/model`, `/effect/rsm` and `/model` were all 404.
- **What needed it.** A ground skill's unit — a Fire Wall's flame, Sanctuary's
  square, a Hunter's trap — is the one visual in this family the client does not
  key off a skill id. It keys it off the unit's *type*, rathena's `UNT_` number,
  which the `0x09ca` packet carries, and for **23** of those types the table's
  answer is not an effect at all: the unit stands as a 3D model, named by a GRF
  path (`외부소품\트랩01` for Ankle Snare's trap,
  `effect\deepblindtrap\deep_trap.rsm2` for Deep Blind Trap's). Those 23 drew
  nothing in the replay viewer, and a trap is common enough in a replay to be
  worth the route. All 23 names resolve against the current client: 10
  `외부소품\트랩*`, 9 `event\3차트랩_*`, 4 `effect\*trap\*.rsm2`, no misses.
- **It is `/effect/str`'s shape, including for the Korean names.** Same
  `?file=<name>` token, resolved case-insensitively one path segment at a time,
  same immutable cache policy, same `404` for a name this client never shipped,
  same wildcard CORS on every arm. The names travel as **UTF-8** and are
  percent-encoded whole (`encodeURIComponent`), which is what the extracted tree
  carries — `extract-grf.mjs` decodes the GRF's EUC-KR at extraction time — and
  the one addition is `resolveSound`'s retry: a name that arrives as raw CP949
  bytes read as latin1 is decoded and tried again, so a caller whose own table
  skipped the decode resolves too rather than 404ing on every Korean model.
  Backslashes and forward slashes both work, and the extension may be omitted.
- **`.rsm2` needs nothing of its own**, because nothing here parses RSM. The two
  versions in the unit table — 1.4 for the classic props, 2.3 for the 4th-job
  ones — share the `GRSM` magic and differ only in the geometry layout, which is
  the consumer's problem; the map pipeline already hands `.rsm` bytes over raw at
  `/maps/_m/<hash>.rsm` and the viewer parses them there.
- **One divergence from `/effect/str`, deliberate: the validator.** `str` hashes
  the query, because its body is a *parse* of the file and has no mtime of its
  own. A model *is* the file, so it gets `fileETag` — the mtime+size validator
  `/effect/sound` and `/icons` use — which changes when a patch replaces the
  model underneath, where a query hash would not.
- **Textures stay where they were.** A `< 2.2` model names its textures relative
  to `data/texture/`, which `/effect/texture` already reaches through the `../`
  it allows (`?file=../event/r_trap02.bmp`); a `2.3` model names a bare basename
  that lives beside the model, so `data/model/effect/solidtrap/` →
  `?file=solidtrap/sol_trap`. Both work today, so the new route needed no
  texture work. One gap, reported rather than papered over:
  `deep_trap.rsm2` names a `deep_trap` texture this client's GRF has no file for
  (the folder ships `dee_trap.bmp`), so that model has no texture to fetch.
- **Extraction.** `/effect/model` reads `RESOURCE_DIR/data/model`, which the
  production mirror already holds in full — the whole GRF plus every patch — so
  nothing changes there. A self-hoster extracting only the gateway's subset needs
  `model` in the `--match`; the README's command now includes it, and the same
  tree is the one `--maps` reads a map's models out of.
- `effect.Store` grew a configurable base and prefix so the model store is the
  texture store with a different root (`NewModelStore`), rather than a second
  copy of the case-insensitive walk and the traversal guard.
  `Store.ResolveEffect` is now `Store.Resolve`, since it no longer resolves only
  effects. With no prefix folder to climb out of, a model token's `../` is
  rejected outright instead of reaching a sibling tree.

## 2026-11-13

### Added
- **`/effects/hat_effects.json`** (plus `_en` / `_es`): the costumes whose visual
  is a played effect that `index.json` cannot carry. **22 costumes**, 19 of them
  a `.str` bundle and 3 a `/effects/sprites/<key>/` one, none of them published
  before. Two were reported from the board: `420382` *[Visual] Escudo
  Poenitentia* (`3I4nI57YcRnurxtuIx1B`) and `400149` *[Visual] Aura de
  Betelgeuse* (`Dn2W4LQeTYMcalaPtko4`).
- **Why they were missing.** `--effects` only ever enumerated the costumes that
  draw *nothing* — no resolvable view, or a view whose `.act` is entirely
  alpha-0 — so a costume with a real sprite was dropped before its `.str` was
  ever looked for. Poenitentia is exactly that shape: the shield renders (view
  2594) and the glow around it is a separate
  `efst_Atque_Poenitentia2/caeffect.str`, so the player sees the shield with no
  effect. Betelgeuse is the other shape: it draws nothing, but what it plays is
  a `.spr/.act` rather than a `.str`, which `resolveStr` cannot find, so it came
  out unresolved and reached no catalogue at all — the tool showed nothing.
- **The link is the one the README already pointed at.** `EffectHatItemTable.lub`
  is a flat list with no assets in it, but the client names each `HatEFID`
  constant after the costume's own resource name (`Atque_Poenitentia` →
  `HAT_EF_Atque_Poenitentia2`), so `HatEffectIDs` × `HatEffectInfo` keyed by
  resource name *is* the item → effect map for costumes. 74 of the client's
  2,278 costumes name a constant; 43 of those name a `.str` this client ships
  and 3 more a played sprite.
- **Which of a pair is live is settled by what the GRF holds.** The client ships
  constants that differ only in case (`HAT_EF_BLACK_THUNDER` /
  `HAT_EF_black_thunder`) or by a revision digit (`…_Poenitentia` / `…2`), one
  carrying a `resourceFileName` and the other a built-in `hatEffectID`. The
  `.str` wins when it is in the GRF; Betelgeuse's (`efst_black_thunder/
  ros2023_f.str`, a kRO file) is not, so what publishes is the sprite the
  built-in plays, `data/sprite/이팩트/black_thunder/`. Poenitentia is the only
  costume where both a `.str` and an effect-sprite folder ship, and no costume
  has two shipped `.str` — that case reports as ambiguous instead of guessing.
- Both bundle shapes were checked against the item's own collection artwork:
  `black_thunder`'s frames are the pink rays on `/icons/collection/400149.png`,
  and `caeffect.str`'s textures are the purple cathedral glow on
  `/icons/collection/420382.png`.

### Changed
- `hat_effects.json` and `index.json` are **disjoint** — a costume is in exactly
  one of the two, and a consumer reads both. Nothing moved into `index.json`,
  whose 27 rows are byte-identical to what production serves today: membership
  there means "this costume has no sprite, draw the effect instead", and
  latamvisuais' `sync-db.mjs` acts on exactly that, so adding Poenitentia would
  have deleted its shield. **Republishing is therefore safe on its own, but not
  sufficient**: a consumer has to read the new file to show these effects.
- One costume (`31803` *[Visual] Dobra do Vento*) names a built-in with no asset
  anywhere, and four name a `HatEFID` the client then gives no row — both are
  reported by `--effects` and publish nothing, the same dead end the built-in
  graphic stones reach.
- Where both resolvers reach the same costume, the client's table now checks the
  other: a costume `index.json` resolved by folder name whose `hatEffectTable`
  row names a *different* `.str` is reported, since that is either a wrong
  `STR_OVERRIDE` or a client that moved the file. This client has none. And a
  costume the folder-name rule could not place but the table did is no longer
  reported as needing a manual `STR_OVERRIDE` — the run says it was published
  from `hat_effects.json` instead. That is why `unresolved` drops from 6 to 4.
- `--effects` writes two catalogues per locale now, so the localized item tables
  are parsed once each and held rather than re-read per catalogue, and the
  "is this path in the GRF?" question the new pass asks a few thousand times
  goes through the name index instead of a full 280k-entry walk per call.

### Fixed
- **`/effect/str` no longer 500s on a `.str` carrying non-finite floats.** A
  survey of the 1,198 STR names in the effect tables against production found
  **88 of them answering `500 parse failed: json: unsupported value: +Inf`** —
  1,013 served, 97 genuinely absent from this client. The files are fine and the
  parse succeeded; `encoding/json` refuses to marshal a non-finite float64, so
  one `Inf`/`-Inf`/`NaN` in one keyframe field failed the whole effect and the
  replay viewer drew nothing.
- **Where they are.** Almost entirely the `*_bottom` ground layers of 4th-job
  skills (Dragon Knight, Night Watch, Imperial Guard, Shinkiro, Abyss Chaser) —
  `rockdown_bottom`, `dragonnic_ora_bottom`, `crimsonarrow_cast_bottom`,
  `deft_stab`, `climax_cast_loop` — which is the content the viewer most needs.
- **The fix is to substitute 0 for a non-finite float as the keyframe is read**,
  in `strReader.f32` alone: every float a keyframe holds is read through it, so
  there is one place to get right and nothing to scatter. The keyframe, the layer
  and the file are all kept — a zeroed field is what the D3D client effectively
  draws for one of these anyway, and the rest of the animation is intact. The
  response shape is unchanged (`Str.Sanitized`, the count, is `json:"-"`); the
  handler logs it once per parse, naming the file.
- **Every response carries `Access-Control-Allow-Origin: *` now, not just the
  200s.** The header was set by `api.SetAssetHeaders`, which only a success path
  reaches, so a 404 and a 500 went out bare. In a browser that is not a 404: it
  is `Access to fetch at '…' has been blocked by CORS policy: No
  'Access-Control-Allow-Origin' header is present on the requested resource`,
  and `fetch()` rejects with a status the caller never gets to see — so a missing
  asset was indistinguishable in client code from this host being down.
- **Why that is a real cost here.** Callers probe for assets routinely: a skill
  whose `wav` this client never shipped, a texture an older client lacks. Absence
  is a normal answer they handle by drawing nothing. `holyhit`, `cwound`, `melt`
  and `maximizepower` are four sound names that are simply not in this client's
  tree, and each one was costing the replay viewer a console error instead of a
  quiet skip.
- **The fix is `api.AllowCORS`, a middleware around the whole mux**, rather than
  another call in each handler — the bug was precisely a path that forgot. The
  header is on the header map before anything can write a status, so it covers
  the handlers, `http.Error`, `http.NotFound`, `http.ServeContent`, the mux's own
  404 for an unrouted path, and a 304. Nothing is widened by it: every route is
  public and unauthenticated, there are no credentials (the wildcard would be
  illegal beside `Access-Control-Allow-Credentials`, and a test pins that it
  stays unset), and an error body here is a fixed string. `s.handler()` is now
  the one place the routes and their wrappers are assembled, so a test can drive
  the chain production runs.

## 2026-10-27

### Added
- **`/raw/mobs_en.json` and `/raw/mobs_es.json`.** The 2026-10-18 entry below
  gave every `/raw` table that carries text an English and a Spanish copy —
  except the monster table, which is the one file here not extracted from the
  client, so it stayed pt-BR only and `/raw/mobs_es.json` returned 404. It no
  longer does. Both hold the same 2,732 monsters in the same order with the same
  numbers; **only `name` differs.** Each is literally the pt-BR records with that
  one field replaced, so every locale is indexable by the pt-BR table's ids and
  no locale can drift from another on a stat. `mobs.json` is byte-identical to
  what it was, so nothing that already fetches it changes.
- **The names come from RagnaPlace's other two LATAM gateways** — `laro-en` and
  `laro-es` — because the **client has no monster-name table in any locale**. The
  only monster file under `data/english/` and `data/spanish/` is
  `adventureguide/guide_monster.lub`, and all three copies are byte-identical
  apart from the compile-time path in the bytecode header: ids, no strings.
  `npcidentity.lub` is id → `JT_` constant, `jobname.lub` is sprite folders,
  `navi_mob_br.lub` has no locale sibling, and `i18n/mobchat` and `i18n/sc` are
  dialogue keyed by opaque hashes. In RO the server sends monster names, which is
  the same reason the stats are scraped rather than extracted. The same id on
  another gateway is the same monster in another language, so the association is
  by key — and `sprite` is compared per row to prove it, which stops the run
  rather than filing one monster's name under another's.
- **Matching the pt-BR name as *text* was measured first, and it does not work.**
  Against the client's `msgstringtable_ml.csv`, 20 of 2,732 names match and all
  20 are false positives — interface labels colliding with a monster name, so
  "Mercenário" resolves to *Assassin* / *Asesino* and "Bruxa" to *Wizard* /
  *Hechicero*. That table is the UI message table (`MSI_*` keys), not a monster
  table. Text matching would have covered nothing and corrupted what it covered.
- **`--langs-only`** rebuilds just the two locale files from the `mobs.json`
  already on disk; a normal `--ids` run writes all three, and `--no-langs` writes
  pt-BR alone. `--merge-only` now rewrites the locale files too, from the names
  already in them, so refreshing the resistances can't leave the locales a patch
  behind. The locale pass walks only `mobs.json`'s own ids, never the ~4,600
  client candidates, so it costs one request per monster per locale and no 404s.
- **The locale gateway is confirmed against `/v1/gateways` before any id is
  fetched.** The slug is derived by the third party's own naming convention
  (`laro-pt` → `laro-es`), so it is a proposal, not a fact; one request settles
  it instead of a wrong slug surfacing 2,732 requests later. Two thresholds
  remain as a check on the published file — over 5% of rows falling back, or
  under 25% of names differing from pt-BR (what a slug landing back on `laro-pt`
  looks like). A monster the locale doesn't carry, or whose name comes back
  blank, keeps the pt-BR wording rather than dropping out.
- Measured over the full catalogue: **en** 2,159 translated, 571 the same word as
  pt-BR, 2 fell back; **es** 2,051 translated, 677 the same word, 4 fell back.
  Both files carry all 2,732 ids with numbers identical to pt-BR.

### Changed
- **One rate budget and one fetch protocol for the whole run.** The resume
  `.jsonl` replay, the worker pool and the progress accounting were a single
  `fetchAll()`; the pt-BR pass and both locale passes now share it and one
  `RateGate`, instead of each pass starting with a fresh gate and firing blind
  into a window the previous pass just drained. `--concurrency` now applies to
  every pass. The resume file's `{id, mob}` shape is unchanged, so the
  update-mob-stats skill's post-client-update recovery recipe still reads it.
- **CI runs `tools/*.test.mjs`.** The tools' tests are hermetic — the
  divine-pride fixtures are written rather than scraped and its live checks are
  opt-in behind `DP_LIVE` — but nothing ran them, so neither they nor the new
  locale tests would have gated a push.

## 2026-10-18

### Added
- **Every `/raw` table that carries text now ships in English and Spanish as
  well.** The server runs in three locales and the client keeps a whole second
  and third copy of every string table for them, but `/raw` published only
  pt-BR, so a consumer serving an English or Spanish player had nowhere to get
  the names. `items`, `jobs`, `skills`, `status`, `randomopt` and `classes` are
  now written three times from one `--raw` run: the unsuffixed file stays pt-BR,
  plus `<name>_en.json` and `<name>_es.json` out of the client's `data/english`
  and `data/spanish` trees and its `System/english` and `System/spanish` item
  tables. `hair.json` carries no text and is still written once; `mobs.json`
  isn't extracted from the client at all. `/effects/index_en.json` and
  `index_es.json` are the costume catalogue's two translations — same rows, same
  bundle keys. Nothing that already fetches `/raw/items.json` changes.
  `resources/raw/` goes from ~11 MB to ~32 MB on disk; a consumer still fetches
  only the locale it wants.
- **Every locale's table is indexable by the pt-BR table's ids.** Where a locale
  ships a row but leaves the text empty, the pt-BR wording is kept instead of the
  row vanishing: 4 skill names (318, 3043, 5383, 8028) and 31 English / 43
  Spanish status titles. The exception is `items`, where the client itself
  disagrees — the English and Spanish tables each carry ~427 rows pt-BR has no
  entry for and lack 3–4 that it has. `--raw` prints each count per locale, and
  runs every existing integrity threshold (empty table, half the descriptions,
  a quarter the cast times, half the boxes) once per locale.
- **The curated half of `skills.json` is translated too.** The ~110 ids the
  client leaves unnamed were named in Portuguese, which would have shipped
  Portuguese monster-skill names to an English consumer.
  `UNNAMED_SKILL_NAMES_I18N` holds the English and Spanish wording, and the
  follow-up and same-name suffixes carry all three (`"Crimson Arrow
  (explosion)"`). The `{ sameAs }` entries need no translation — they copy a
  client name that is already in the right language. A test asserts the overlays
  cover exactly the base table's own entries, so a name added without a
  translation fails the suite rather than shipping.

### Fixed
- **`equipSlots` now reads the equip-slot line in all three locales.** It matched
  only the pt-BR labels and slot words, which was invisible while only pt-BR was
  published and would have left `equipSlots` empty on 2,082 English and 2,078
  Spanish rows. Matching the union of all three locales' wording rather than
  switching on the locale is deliberate: each localized table carries a scatter
  of the other two's wording, and no word here names a different slot elsewhere.
  Three pt-BR rows gained a slot they should always have had — 14301, 20371 and
  20494 are half-translated and spell theirs in English or Spanish. The
  `--effects` enumeration is unchanged (32 effect-only costumes, byte-identical
  catalogue): all three have a view that draws.

### Known
- `items_es.json` carries one unrepaired Cyrillic letter — `и` in 4637 *Carta
  Legión Inmortal*, where the Spanish text means "y". It is the same row-0xAC
  corruption `LATAM_ACCENTS` repairs, but that table maps to accented Latin and
  nothing supports a mapping for this cell, so `--raw` reports it rather than
  guessing. Pre-existing in the client.

## 2026-10-02

### Fixed
- Equipment layering now uses the full client numeric priorities, including
  direction overrides and equipment-slot defaults. Garments use robe priority
  400, so the small devil wings (12) cover the bone scarf (2530) when facing away.
  Fixed equipment positions keep layering independent of other equipped sprites.
- The client's 83 riding exceptions are retained and respected instead of forcing
  those accessories behind the mount. Explicit `headgearBehind` still wins.
- Rebuilt the layer table from the current origin client: 560 numeric overrides
  and 1,394 unambiguous equipment-slot defaults. The resolver rebake also refreshes
  slot defaults from `raw/items.json`.

### Validation
- Audited 2,859 accessory and 330 garment definitions in both genders and eight
  directions. Compared 39,248 rendered before/after combinations; 736 definitions
  lacked usable assets for the Swordman sweep. These client-declared names are
  recorded as unavailable, and numeric overrides are checked even without
  those assets.
- Added the reported outfit to the committed golden fixture pack in all eight
  directions, plus tests for numeric ordering, stable ties, rear layers, riding
  exceptions, and equipment positions independent of other sprites.

## 2026-09-14

### Removed
- **The Cloudflare zone is no longer managed from this repo.** `cloudflare/`,
  `tools/apply-cloudflare.mjs` and `.github/workflows/cloudflare.yml` are gone;
  the zone is managed by hand in the dashboard. Deleting them changed nothing in
  Cloudflare — the zone-wide settings the sibling projects rely on stay as they
  were. The cache rules had been unable to match anything since the host was
  grey-clouded on 2026-09-09, and re-proxying is no longer a one-click rollback.
  `deploy.yml` is now the only workflow holding a credential.
- **The edge purge in `tools/patch-cycle.mjs`**, which has only logged "skipping"
  since the grey cloud. `CF_ZONE_ID` and `CF_PURGE_TOKEN` are no longer read.
- **`tools/diff-origins.sh`.** It compared two live origins, and there is one.
  Its default candidate host no longer resolves.
- Comments across the Caddy site block, the units, the workflows and the
  gateway that narrated the Worker and the proxied era; dead code
  (`DrawObject.Zero`, `reader.remaining`, `reader.u8`); and `GATEWAY_PORT` from
  `.env.example`, which nothing has read since the compose file went.

### Added
- **`/raw/skills.json` names the skill ids the client leaves unnamed.**
  `skillid.lub` defines 1,801 skill ids and `SkillInfoList` names 1,559 of them.
  Replays carry some of the rest (Crimson Arrow's explosion, the Tetra Vortex
  elements, every monster's `NPC_*` skills), so RagnaRecap printed `skill#686`
  and kept two hand-written tables to patch over it. Those names now come from
  here, and the table grows from 1,559 rows to 1,726. This is the first
  curated content in `/raw`, and it is fenced off: an id is only filled while
  the client leaves it unnamed, the first patch that names one wins, and
  `--raw` logs which table entries that has made redundant.

  46 **follow-up hits** are named after their parent plus a pt-BR suffix
  (`Flecha Escarlate (explosão)`) and carry a new `parent` field. The pairs are
  derived from the SKID constants (`_ATK`, `_FIRE`, `_MELEE`, …), with
  `FOLLOW_UP_OVERRIDES` for the ones that don't line up: the `WL_SUMMON_ATK_*`
  spheres, where ground pairs with `WL_SUMMONSTONE`, and the Fire Expansion
  variants. Because the relation comes from the constant, **12 rows the client
  already names gained `parent` too**: Magni/Modi Lumen → Gemini Lumen, both
  Chuva Estelar hits, Atirar Rosas, Invocação do Abismo, and the six elemental
  spirit `_ATK` hits. `parent` also survives a patch that names a follow-up, so
  that patch cannot change what a consumer counts.

  121 more ids get a name from `UNNAMED_SKILL_NAMES`. Most are a pt-BR reading of
  a monster skill's constant. Some copy the client's name for the skill they
  mirror (`NPC_CHEAL` → *Sopro Divino*) or for the other half of a `2` pair
  (`NPC_DEADLYCURSE` ← *Praga Mortal*), and none of these get a `parent`. 40 ids
  whose constant supports no name (`NPC_KEEPING`, GM and event skills, the
  unreleased `6001`–`6006`) stay out and are printed by `--raw`.

  Then checked against 664 replays: they reference 762 distinct skill ids, and
  six were still missing. Those are now named. 492 `ITEM_ENCHANTARMS` is
  *Encantar Arma*, what the Elemental Converters cast, seen in 63 replays.
  753 `NPC_DAMAGE_HEAL` copies *Curar*, and 778 `NPC_STRIP_SHADOW` is *Remover
  Equipamento Sombrio*. 473 `SM_SELFPROVOKE` is *Provocar (em si mesmo)*.
  2573 `RL_B_FLICKER_ATK` is *Ignição (Armadilha Aderente)* with parent 2556,
  since it always follows an Ignição. 5306 is not in LATAM's `skillid.lub` at
  all. It is added through `SKID_ADDITIONS` under kRO's
  `AG_DESTRUCTIVE_HURRICANE_BUFF`, as *Tufão Destrutivo (bônus)* with parent
  5215. Every skill id in those replays now resolves.

  Two client names changed. Vigília Noturna's gun modes (5496, 5497) shipped
  under the base skill's exact name and are now *Vigília Noturna
  (metralhadora)* / *(espingarda)* (`SAME_NAME_SUFFIXES`, only while the names
  stay identical). They get no `parent`, because replays send the use under
  those ids and only the damage under 5405. Skill names are also trimmed: 2280,
  5240, 8048 and 8059 carried a trailing space.

- **Follow-up hits without an icon are served their parent's** at
  `/icons/skill/{id}.png`: 38 of them, e.g. 5236 now draws Flecha Escarlate.
- **Monster skills get a generic icon.** The GRF ships no icon BMP for any
  `NPC_*` skill, named or not (708 Cometa, 768, 779 included), so all 200 were
  404s. They now serve the icon divine-pride shows for every monster skill. That
  is pixel-for-pixel the client's own `item/hfli_sbr44.bmp`, the homunculus
  skill S.B.R.44 (8012), so it comes out of the GRF like every other icon. A
  monster copy of a player skill (`NPC_CHEAL`) gets the generic icon, not the
  player skill's.

### Fixed
- **Item names are trimmed too.** Seven shipped with trailing spaces, up to seven
  of them (`"Carta Maya Silente       "`, 300239; `"N-DEFM       "`, 29528). No
  other field of `items.json` changes.

- **A patch that changed only `data/luafiles514/` never rebuilt `/raw`** or the
  skill/status icons. The raw rebuild keyed on `System/*.lub`, but every table
  except `items.json` reads the GRF, so a patch that named a new skill without
  touching `iteminfo` left the old name live. It went unnoticed only because
  maintenances ship both. The patch cycle now rebuilds `/raw` on any
  `data/luafiles514/` file (or `msgstringtable_ml.csv` / `itemmoveinfov5.txt`)
  and the icons on `skillinfoz/` or `stateicon/`.

## 2026-09-13

### Fixed
- **Garments that rendered as a *different* garment.** `garment=245`
  (*[Visual] Cesta de Pitaya Vermelha*) returned byte-identical images to
  `garment=129` (the green basket) on every job but the three new 4th-class
  bodies. Same mistake as the 2026-08-29 backpack leftovers, with a rarer donor:
  Gravity built `로브/c_pitaya_r_bag/` by copying `c_pitaya_g_bag/`, dropped a red
  folder-root `.spr` in, and left 343 of the 355 per-job `.spr` as the green one.
  The ≥10-folder rule cannot see a donor shared by two folders.

  `--prune-robes` gained a second rule, and its evidence is exact rather than
  statistical: folder F has its own root `.spr`, and one of F's per-job slots is
  byte-identical to a **different** garment G's root `.spr`. F's artwork is its
  root, so that slot is G's, F was copied from G, and every per-job sprite in F
  whose content G also carries (root or per-job bank) goes. Folders that share one
  root `.spr` are the same artwork and never donors to each other; a folder with
  no root `.spr` is never touched, since there is nothing to fall back to.

  In this client it removes 701 sprites from 6 folders: `c_pitaya_r_bag` (245,
  343 ← c_pitaya_g_bag), `huse_luk_r_wing` (160 *Asas de Garuda*, 330 ←
  angelribbonwing — red wings, were drawing white ones), `c_surf_board` (180
  *Prancha de Surf Azul*, 21 ← c_surf_board_poring — the female 2nd/3rd-job slots
  drew the Poring board), `c_g_daehyon_sword_tw` (3 ← c_t_bear_bag; the folder
  even ships a stray `c_t_bear_bag.spr` at its root), `c_cat_fork` (2 ←
  thanatos_sword), `wing_of_angel_move_gd` (2 ← wing_of_angel_move). Donors
  render byte-identically before and after. Verified by rendering 245/129,
  160/42 and 180/186 locally before and after, both genders.

- **The robe index is version 2** (adds `rootHash`). `--prune-robes --index`
  rebuilds a stale or unreadable index in place instead of refusing it, so the
  patch cycle's `/var/lib/ragassets/robe-index.json` heals itself on its next run
  rather than failing every patch until someone deletes it.

- **The patch cycle never refreshed the robe index.** It was built once, on the
  first cycle, and every later prune planned against that snapshot of the tree.
  A garment folder added by a later patch was never pruned at all, and a slot a
  patch redrew would have been deleted on the strength of the hash it used to
  have. The cycle now rebuilds the index whenever a patch ships anything under
  `data/sprite/`, which costs the ~31s the index was meant to save, only on the
  cycles that can change the answer.

  **Deploying this code does not fix production by itself**: the leftovers live
  in the box's `mirror/`, which the patch cycle only prunes when a patch arrives.
  Run `flock /run/lock/ragassets-patch.lock node extract-grf.mjs --prune-robes
  mirror --index /var/lib/ragassets/robe-index.json` in `~/ragassets` once and
  restart the gateway (the parse cache holds the old sprites). A browser that
  already fetched one of these renders keeps it: renders are `immutable` under a
  query-derived ETag, so only a changed URL reaches it.

## 2026-09-10

### Added
- **Pushing to `main` deploys again.** The repository has had no automated deploy
  since the 2026-09-08 cutover: `deploy.yml` shipped the Cloudflare Worker, and
  when the Worker was deleted the file became a test-only `ci.yml`. Deploying has
  been a hand-run SSH session ever since. A new `deploy.yml` closes that, and the
  two halves are `.github/workflows/deploy.yml` on the runner and
  `deploy/deploy-from-ci.sh` on the box.

  It runs on `workflow_run` after CI rather than on `push`, for two reasons. The
  tests gate the deploy without the suite running twice. And it deploys
  `workflow_run.head_sha` — the commit CI actually tested — not the tip of
  `main`, which are different commits whenever a second push lands mid-run, and
  taking the tip would ship an untested commit under a green check.

  The binary is still built on the box, because it is aarch64. The runner does
  nothing but hold the key and ask.

- **The deploy key can only deploy.** This repository is public and both existing
  workflows carry a warning that the next credential anyone would add here is an
  SSH key into the origin. So the key is restricted server-side by a forced
  command in `authorized_keys`: whatever the client sends arrives as
  `SSH_ORIGINAL_COMMAND` and is read as data, never executed. It cannot open a
  shell, allocate a pty or forward a port. The box then refuses any commit that
  is not already an ancestor of `origin/main`, which is what turns "it can only
  deploy `main`" from a comment into a rule — without it the key could ship a
  commit pushed to a throwaway branch. It needs no sudo rights beyond the single
  no-wildcard `systemctl restart` line that `deploy/ragassets.sudoers` already
  grants the patch cycle. The host key is pinned; the origin IP is public, so
  that pin is the only thing between the runner and an impostor.

- **A failed deploy puts the old binary back.** `go build` writes beside the
  running binary and the install is a rename, so an interrupted build cannot
  leave a truncated file where systemd expects an executable. The previous binary
  is kept, and if the restarted gateway does not answer `/healthz` within twenty
  seconds it is restored and restarted. "The unit is active" is not the same as
  "it answers": the gateway `log.Fatalf`s at boot when the mirror is missing, and
  `Restart=always` makes a crash-loop look alive between attempts. The check then
  asks for a real render and a real icon, because a gateway that answers
  `/healthz` and 500s on every sprite is the failure worth catching. This is a
  code rollback only — the CDN path is still gone and still fixed forward.

- **A drifted systemd unit is now reported instead of ignored.** The deploy ships
  code and not units, deliberately: installing a unit means being able to rewrite
  `ExecStart`, which would turn the deploy key from "can deploy" into "can run
  anything as root". So it diffs `deploy/*.service` and `deploy/*.timer` against
  `/etc/systemd/system/` and says which drifted, leaving the install to a human.
  Without it the failure is silent in the worst way — systemd prints "unit file
  changed on disk" into the restart output, the deploy goes green, and the box
  keeps running the old unit. The first real deploy found exactly this: the
  installed `ragassets-gateway.service` still carried the pre-cutover comment
  saying Cloudflare caches in front of Caddy. Comment-only, no directive changed,
  now synced and reloaded.

- **The deploy takes the patch cycle's lock.** `apply-patches.mjs` spawns
  `extract-grf.mjs` by a relative path several times per cycle, so a `git reset`
  between two of those spawns produces a run that used two different extractors —
  a bug that surfaces months later in the output rather than in a log. Both sides
  now hold `/run/lock/ragassets-patch.lock`. The deploy waits up to ten minutes
  and then fails rather than blocking behind a multi-hour maps rebuild, since it
  is re-runnable; a cycle that fires during a deploy fails its own `flock -n` and
  the timer retries in ten minutes.

### Fixed
- **A mount now covers the costume hanging in front of it.** Riding a peco with
  a bib-style costume (`job=21&headgear=2095`, the Deviruchi apron) painted the
  costume over the peco's face: the accessory hangs at the rider's chest, and on
  a mount that is exactly where the animal's head is. The same thing happened on
  every mount and with every costume that hangs — the 20th-anniversary set, long
  costume hair, stoles.

  The animal is not a layer the renderer can order. It is drawn into the body
  sprite together with the rider, in one image, so "the peco's head is in front
  of the rider's chest" is a fact about the drawing and not about z-order. What
  the renderer can order is the accessory, and for a mounted job the answer is
  now behind the body: shadow, accessory, body, head. The rider's face stays in
  front of the animal (putting the head behind it hides the face), and so does
  anything worn on the head or the face.

  Which accessories move is decided from their own geometry, because nothing in
  the client's data separates them — a hat and a bib are both "accessory,
  attached to the head". An accessory whose drawing reaches more than 24px below
  the body's head attach point is taken to be hanging onto the animal. Measured
  from the attach point rather than from the art, that number is the same for
  every job, and it sits in the gap between what is worn on the face (a mask, a
  cigarette, a wide-brimmed hat: at most ~17px below the collar) and what hangs
  from the neck (a bib costume starts around 35). The decision is made once per
  render over the whole action, so an accessory cannot change layer mid-animation.

  `Resolver.IsMountedJob` reads the animal out of the body sprite's name (페코,
  사자, 그리폰, 늑대, 쁘띠, 알파카, 멧돼지, 타조, 여우, 켈베로스, 해태, plus the
  latin `*_riding`/`*_chicken` names and madogear). The poring and toad mounts are
  deliberately excluded: they carry the rider below the waist and leave the chest
  clear. There is no client table for any of this — the client has no rule that
  needs one, and `TB_Layer_Priority`'s `isIgnoreRiding` flag, the one place riding
  appears, only marks the shoulder-pet accessories without saying what it does.

  Renders of jobs on foot are byte-identical; the change is confined to the
  mounted jobs, and to the accessories that hang.

## 2026-09-09

### Changed
- **`assets.latam-tools.com.br` is grey-clouded: Cloudflare is DNS only for this
  host.** Browsers reach the box directly and Caddy holds a Let's Encrypt
  certificate. The zone still proxies the four sibling projects; this hostname is
  the exception.

  The CDN was losing to the origin it was fronting, and the reason was routing
  rather than caching. Cloudflare's anycast sent roughly a quarter of Brazilian
  requests to Miami or Newark instead of Rio, and the penalty applied to cache
  hits as much as misses:

  | serving colo | cached render | uncached render |
  |---|---|---|
  | GIG (Rio) | 122 ms | ~135 ms |
  | MIA (Miami) | 412 ms | ~840 ms |
  | EWR (Newark) | 452 ms | — |

  That is what "it was fast yesterday and slow today" was. It is a lottery per
  connection, not a steady tax, and every request multiplexed onto a connection
  that landed badly pays the same penalty — which is why a paperdoll rotation
  showed five requests at a uniform 650 ms.

  The cache was not buying enough to justify the detour. 98.7% of the 228,002
  `/image` requests reaching the origin in a day were for URLs never requested
  before, because the query encodes an entire character configuration. Stripping
  the frontend's `v=` tag, which changes on every release, would have recovered
  5,097 of them — 2%. From a Rio colo a miss cost only ~15 ms more than a hit, so
  even where the cache did work it was saving very little.

  Direct, from Brazil, the same never-seen render costs **19 ms**, against a
  best-case 135 ms and a common-case 650 ms through the edge. The origin itself
  has been flat at a 2-4 ms p50 for the whole period; none of this was ever
  render time.

  What was given up: Cloudflare's DDoS absorption, its WAF, Always Online, tiered
  caching, and the hidden origin IP. This box is now directly addressable with no
  scrubbing in front of it, and the address is in public DNS permanently.

  A per-IP rate limit was considered and deliberately not built: usage is watched
  through Oracle's instance metrics instead, and the limit gets written if
  something actually abuses the box rather than in anticipation. Request logging
  was declined on the same grounds, which is worth stating plainly because it is
  the sharper half of the trade — nothing records a client IP, so abuse is
  visible in aggregate load but the caller cannot be identified or blocked
  individually without adding a log first.

  The rollback is one click, and cleaner than expected: flipping the record back
  to orange restores everything, because a publicly-trusted certificate satisfies
  Full (strict) exactly as the Cloudflare Origin CA one did. The cache rules were
  left in place, dormant, so re-proxying does not silently lose render caching.

### Cleanup
- **ACME replaces the Cloudflare Origin certificate.** The old one is valid only
  to Cloudflare and rejected by every browser, which was fine while no browser
  saw it. Caddy now obtains and renews a Let's Encrypt certificate over HTTP-01,
  so **port 80 must stay open** — not for visitors, who are redirected, but for
  the renewal. This could not have been done before the flip: Cloudflare
  terminated `:80` at the edge and Always Use HTTPS turned the challenge into a
  redirect. Issuance took 8 seconds once the record was grey.
- **`/raw` compression became browser-facing.** Caddy already gzipped and zstd'd
  those tables for the origin-to-edge leg, since Cloudflare recompressed for the
  browser. With no edge there is no second pass, so that directive is now the
  only thing between clients and an 8.8 MB `items.json`. Verified: 9,256,022
  bytes uncompressed, 1,215,153 gzip, 1,164,702 zstd.
- **The patch cycle's edge purge is dormant**, along with `cloudflare/cache-rules.json`.
  Both are kept for the rollback path and marked as inert where they live. The
  purge existed because the stably-named indexes are served `immutable`; serving
  direct fixes that outright rather than working around it, since a new visitor
  now gets current bytes with no edge copy to go stale. Leaving `CF_ZONE_ID` and
  `CF_PURGE_TOKEN` out of `patch.env` is the intended state.
- **Docs corrected where they had become actively misleading**: `CLAUDE.md` said
  Cloudflare was a CDN cache and that the origin IP was hidden, `README.md`'s
  request-flow diagram put Cloudflare in the path, and the gateway, the systemd
  unit and `tools/provision-oracle.sh` all described a topology that no longer
  exists.

### Performance
- **APNG frames are written as dirty rectangles, not full-canvas repaints.**
  Every frame after the first now carries only the box enclosing its visible
  pixels, placed back at an `fcTL` offset, with `DISPOSE_OP_BACKGROUND` clearing
  that box before the next frame draws. The composited animation is identical;
  what changes is how much of it deflate has to read.

  The renderer was never the slow part. Profiling the worst request in a day of
  the access log — a 24-frame 320x320 animation with two headgears and a garment
  — put rasterising at 4.8 ms and the APNG encoder at 40 ms, with 56% of all CPU
  samples inside `compress/flate`. The sprite occupies 55x110 of that canvas, so
  the encoder was spending nine tenths of the request compressing transparent
  padding. A caller asking for `canvas=320x320` wants the frame that size; it
  does not follow that every frame has to be *stored* that size.

  Lowering the compression level is the obvious alternative and it does not work:
  `BestSpeed` measured both slower (41.9 ms vs 36.0 ms) and 75% larger, because
  long runs of identical transparent pixels are exactly what the default level's
  lazy matching is good at. The win has to come from feeding deflate less, not
  from asking it to try less hard.

  | canvas | encode before | after |
  |---|---|---|
  | 320x320 | 36.4 ms | 12.2 ms |
  | 248x232 | 12.0 ms | 5.4 ms |
  | 208x210 | 26.8 ms | 25.9 ms |
  | 76x112 | 1.6 ms | 1.1 ms |

  The gain is proportional to how much padding was asked for, which is why
  208x210 barely moves: that shape is a three-headgear costume whose sprite
  genuinely fills its canvas. End to end the 320x320 request goes from 44 ms to
  19 ms and from 92 KB to 67 KB. This matters at the tail rather than the median
  — origin p50 was already 3 ms — but the tail is what a browser loading a dozen
  previews at once actually feels: the box has two cores, so 70 ms of CPU per
  render queues into whole seconds under a burst, and 320x320 was 1% of a day's
  requests and 20% of every response over 100 ms.

  The first frame stays full-size deliberately. `IHDR` takes the image's
  dimensions from it and the APNG spec pins its `fcTL` to the canvas, so cropping
  it would silently resize the output the caller asked for.

  Because this moves bytes under an ETag that is a hash of the query and not of
  the content, `tools/diff-origins.sh` reports differences by design and cannot
  be the gate. The gate is pixel equality instead, checked three ways across 14
  request shapes taken from the production log: recomposited through the APNG
  library, through Pillow, and through ffmpeg, for `/image` and `/gif` both.
  Anything already holding a cached render keeps the older, larger bytes until
  its URL changes, which is correct — they draw the same picture.

## 2026-09-08

### Added
- **`/effects/footprints.json` — the footprint stones.** The six *Pegadas* the
  graphic-stone catalogue skipped now ship as a catalogue of their own, with
  their assets. A footprint is not one looping effect: the client stamps a decal
  per footstep out of `FootPrintEffectTable`, four `.str` per row (a mark on the
  ground and a puff above it, each with a left and a right variant) plus the
  numbers that space them along the walk line. That has no single `effect` key to
  put in `stones.json`, which is the only reason it was ever left out — the
  assets were all in the GRF.

  All six bundle all four halves, into ordinary `/effects/<key>/` bundles from
  the same pass and deduped against every key it produces, so the two panda
  footprints share one puff. Every row is listed whether or not it bundled:
  being in this file is what marks a stone a footprint, and a consumer can then
  say "it draws while you walk, the artwork just isn't extracted" instead of
  `stones.json`'s "nothing can ever draw this".

  Every placement number is written out explicitly, because the client's default
  for an absent field is never the neutral value: a row with no `Scale_Bottom`
  draws at `0.05`, not `1`, and one with no `Stride` — five of our six — steps
  every `50`, not every `0`, which would stamp the whole walk on one spot. The
  defaults are read off `HatEffect_F.lub`'s `GetFootprintStr*` accessors, each of
  which ends in the literal it falls back on, and are pinned in
  `FOOTPRINT_DEFAULTS`.

  `stride`/`gap`/`heightTop` are in the `.str`'s own pixel unit and are *not*
  multiplied by `scale*`, which normalizes art authored at different sizes. The
  client's own numbers show it: the only two rows in the table that set `Stride`
  (35 and 60) also carry its largest scales (0.1 and 0.2), so read as pre-scale
  pixels their strides would be 3.5 and 12 — an order of magnitude under the
  drawn size of the art they space. README's [Footprints](README.md#footprints)
  section carries the measurements and the px-per-cell cross-check.

### Changed
- **Moved off Cloudflare Workers, R2 and KV onto one self-hosted origin.**
  Cloudflare keeps DNS and CDN caching; everything else comes back in-house, to a
  single Oracle Cloud Always Free ARM box running the gateway and Caddy as native
  systemd services with the client mirror on local disk.

  Two measurements drove it, and the entries below from the Cloudflare period are
  the record of both.

  The extraction could never be complete on a runner. The derived stores — icons,
  illust, effects, raw, maps, bgm, sounds — need a merged view of the whole
  client, and a GitHub runner is stateless while the mirror is ~15 GB. That is
  why `update-assets.yml` only ever shipped `data/sprite`, `data/palette`,
  `data/imf` and `data/texture/effect`, and why a patch that added an item
  updated its sprite and never its icon. It was never a CPU problem, so no amount
  of compute would have fixed it.

  And renders were never cached. On a Worker route the Worker runs *in front of*
  the cache, so a response it returns is never stored — confirmed in production,
  where `/image` came back with no `CF-Cache-Status` header at all and re-rendered
  on every request. The per-colo render cache added on 2026-09-05 existed to
  compensate for that, keyed by a deploy epoch. A plain origin behind a proxied
  record has the zone cache work normally, so `/image` is now edge-cached for the
  first time.

- **The patch poll moved onto the box.** `tools/patch-cycle.mjs`, driven by
  `ragassets-patch.timer` every ten minutes, replaces the Worker cron, its two KV
  keys, the `repository_dispatch`, and `update-assets.yml`. State is a local file,
  written last and only on a fully successful cycle — the same invariant the
  Worker held, since a failed cycle that advanced the sequence would skip the
  patch forever.

  The cycle now rebuilds each derived store whose inputs a patch actually
  touched, which is the whole point of the move: **a patch that adds an item
  updates its icon and its data tables, not just its sprite.** Gating on the
  patch's file list is what keeps a ten-minute timer affordable — the game
  patches two or three times a day, but only a maintenance touches those inputs,
  and the common cycle is a 304 with no body and no disk write.

  It also restarts the gateway, which is now mandatory rather than hygiene: the
  parse caches are keyed by name and the effect store's directory index is built
  once per folder, so a live process would serve a patched sprite from a stale
  parse and 404 a new effect file forever.

### Removed
- The wasm entry point (`gateway/cmd/worker/`), the R2 `Source` and effect
  `ObjectStore`, the existence manifest and `cmd/gen-manifest`, `Manager.Cached`
  and the prefetch machinery around it, `wrangler.jsonc`, `worker/`, the four R2
  shell scripts, and `update-assets.yml`.

  A forward deletion, not a revert. The port had removed nothing — the native
  server kept all eleven routes and CI kept testing it — so reverting the range
  would have dropped `/effects/stones.json`, restored the substring-based
  `If-None-Match` comparison, and put back the 64-hex table ETags. Every
  post-port fix to shared code survives.

- `deploy.yml` became a test-only `ci.yml`. It was the repository's only test
  automation, so deleting it would have silently removed `go vet`, `go test`,
  `gofmt` and the extractor tests along with the deploy.

### Fixed
- **Portuguese accents that reached `/raw/items.json` as Cyrillic.** Three item
  descriptions — 19405 *Sabores Outonais*, 19406 *Fogueira de Graças*, 400016
  *Boneco de Peru* — read `Cabeуa`, `Nьvel necessрrio`, `Chapжu`, `aparЖncia`,
  `Aусo de Graуas`. Every wrong letter is a Cyrillic one from KS X 1001 row 12
  (lead byte `0xAC`), and the six of them map one-to-one onto the accents they
  displaced: `Ж`→`ê`, `ж`→`é`, `р`→`á`, `с`→`ã`, `у`→`ç`, `ь`→`í`.

  The damage is upstream of us, not in the decode ladder. EUC-KR encodes no
  accented Latin at all — the whole `A1-FE x A1-FE` space holds not one of
  `á à â ã é ê í ó ô õ ú ç` — so the translators' text was at some point read
  through a plain EUC-KR table and re-encoded from the Cyrillic that fell out.
  What `iteminfo_new.lub` actually contains is UTF-8-encoded Cyrillic, not
  `0xAC` byte pairs: `Nьvel` is `4E D1 8C 76 65 6C`. The strings therefore take
  the UTF-8 branch of `decodeClientString`, decode cleanly, and come out wrong,
  which is why the repair is a pass over the decoded text rather than a change
  to the charset ladder or its Hangul tie-break. It also explains the per-string
  granularity that made this look like a heuristic misfire: 19406's `Cabeуa` and
  its intact `Nível necessário` are separate strings in the file, one mangled
  upstream and one not.

  Only those six cells are attested and only six are mapped. The mapping is
  arbitrary — `é` is cell `D8` and `ê` is `A8`, nowhere near their Latin `0xE9`
  and `0xEA` — and the client's own fonts (`System/font/SCDream{4,6}.otf`) carry
  Cyrillic and Hangul but no accented Latin whatsoever, so there is no glyph
  table to derive the other sixty cells from and guessing them would invent a
  mapping nothing supports. A string holding Cyrillic outside the table is left
  strictly alone, and `--raw` now reports any that survives rather than shipping
  a wrong letter quietly.

  Two more rows were mangled the same way and no one had noticed, because the
  corruption sat in `unidentifiedDescriptionName`, which `items.json` does not
  carry: 31368 *[Visual] Chapéu do Festival da Colheita* and 31580 *[Visual]
  Espetinhos*, both `Item nсo identificado`.

- **Errors and 404s carry a cache policy.** Every non-2xx now routes through
  helpers that apply `api.SetErrorHeaders` / `api.SetMissingHeaders`. Both
  existed and were tested but had no caller on this side — only the Worker wired
  them in. Harmless while nothing downstream cached; not harmless now, because a
  bare `http.Error` inherits whatever the handler stamped before failing, and an
  error stored as `immutable` under a query-derived ETag revalidates to 304
  against that same query and stays broken until the client bypasses its cache.

### Cutover
- `assets.latam-tools.com.br` now resolves to the origin, proxied. Measured
  immediately after: **`cf-cache-status: MISS` then `HIT` then `HIT`** on
  `/image`, and the same on `/gif`. Renders had never been edge-cached before —
  on the Worker route the header was absent entirely, which the first workflow
  run had re-confirmed minutes earlier against the still-live Worker.
- `/` and `/healthz` report `DYNAMIC`, so the bypass rule works. `/raw/*` still
  answers `304` to a conditional GET behind `max-age=300, must-revalidate` — the
  contract three sibling projects depend on. All seventeen routes verified
  through Cloudflare.

- **The rollback was then removed, deliberately.** Both Workers, the `ragassets`
  R2 bucket (276,740 objects, 16.4 GB) and the `UPDATE_STATE` KV namespace are
  deleted. There is no flip-DNS-back path any more; recovery means rebuilding
  from the box or re-extracting from a client, both of which are scripted. The
  Worker had served 143.5k requests with 21.4k errors in its final window, which
  is the wedged-isolate problem quantified and the reason not to keep it warm.

## 2026-09-06

### Fixed
- **Isolates wedged, and the shim kept feeding them.** The cause of the hung
  invocations, found by pointing `/debug/r2`'s in-flight snapshot at a live burst
  instead of reasoning about it. One isolate was holding **seven requests frozen**
  — stages `cache-lookup` and `prefetched`, ages advancing in lockstep, the oldest
  at 17,094,365 ms, which is four and three quarter hours. Another held one for 23
  minutes. None ever completed.

  A Go runtime can stop making progress without returning from main, so
  `go.exited` stayed false and the shim went on dispatching into a corpse. Every
  request routed there joined the pile. That is what the platform was reporting as
  "your Worker's code had hung and would never generate a response", and what
  reached clients as empty-bodied 500s — not a slow render, an isolate that
  stopped and kept accepting work.

  Two parts. Each instance records its outstanding dispatches, and one that has
  been outstanding for 12 s condemns the instance: it is dropped from the cache and the
  next request boots a fresh runtime. A render's median is 143 ms and its worst
  observed 1.3 s, so nothing healthy can reach that, and it sits under the
  platform's own hang detector — the aim is to stop feeding a dead runtime before
  requests start being killed, not after.

  Detection has to be in JS. Asking a wedged runtime whether it is wedged is a
  question that cannot come back; `/debug/r2` answered at all only because the
  request landed on a different isolate. The shim already knows what it dispatched
  and what never returned.

  Condemning protects the requests that come *after*, though, not the ones already
  inside — measured post-deploy against cold isolates, detection alone took hung
  invocations from 45-52 per 60 down to 10 per 180 and stuck requests from seven
  to none, but those 10 were still lost. So the second part: a dispatch that has
  not returned in 8 s is abandoned and the request re-served from a fresh runtime.
  A render is a pure function of its query, so re-running one costs nothing but
  time, and a request that gets no response is strictly worse than one that waits.
  Eight seconds clears any real render (median 143 ms, worst observed 1.37 s) and
  leaves room inside the platform's hang detector for the retry to land.

  Four was tried, since the whole cost falls on the one request that waits the
  threshold out. It did halve that wait, 8,546 ms to 4,181 ms — and brought back
  twenty "Worker exceeded memory limit" exceptions per 360 renders, from zero. A
  shorter threshold fires more retries, every retry condemns an instance, and a
  condemned instance cannot be freed while the goroutines parked inside keep the
  runtime reachable. An OOM takes down everything in flight; the timeout costs one
  request a few seconds. Eight stays until the leak is fixed rather than budgeted
  around.

  This is also why the age-based recycling below measured identical to nothing: it
  retired healthy instances on a timer and left wedged ones in service, which is
  exactly backwards. The signal is the wedge, not the age. Requests already stuck
  are beyond rescue — a Go runtime mid-render has no interruption point — so what
  this buys is that they stop accumulating.

### Investigated (no change shipped)
- **Instance recycling does NOT help either.** The second theory, tested the same
  way and rejected the same way. Reuse means one Go runtime serves every request
  an isolate sees, accumulating state it cannot shed — above all goroutines parked
  forever on promises that never settle, one of which the R2 store abandons on
  every read timeout by design. Retiring an instance after N requests or T seconds
  should have cleared them.

  The first two measurements disagreed wildly (34 hung, then 1), because the runs
  differed in more than the code: one followed a three-minute `/healthz` loop that
  tripped the request limit repeatedly, forcing exactly the cold starts that
  correlate with hangs. So the limits moved to wrangler vars and both arms were
  measured under one protocol — quiet for four minutes, then a tailed pair of
  60-render bursts — differing only in a config value:

  | arm | clients | hung invocations |
  |---|---|---|
  | recycling off | 115/120, 5 × 500 | 5 |
  | 500 requests / 5 minutes | 115/120, 5 × 500 | 5 |

  Identical. The machinery is removed rather than left disabled: dead code
  justified by a rejected hypothesis is the thing the previous entry was reverted
  for.

  What the A/B did establish is a number worth keeping. Roughly 4% of
  *never-before-rendered* URLs fail even in steady state — 5 of 120 in both arms.
  Cached renders never fail, which is why visuais loads clean and why this stayed
  invisible: every visitor there requests the same 56 URLs. A user who is the
  first to view a given costume combination can still get a broken image.

- **Stale bindings are NOT what hangs a render.** Recorded because it was a
  plausible theory, it was tested, and it was wrong — so nobody has to test it
  twice. The shim reuses one wasm instance per isolate and `bind()` resolved the
  R2 bucket and `caches.default` once, out of whichever request happened to boot
  it. Reusing a handle from a finished invocation is genuinely against the
  platform's rules, and it looked like an exact fit for invocations the runtime
  was killing with "your Worker's code had hung and would never generate a
  response".

  Both halves were built and deployed: the shim refreshing `env`/`ctx` on the
  runtime context object before each dispatch (which does reach Go — wasm_exec's
  proxy resolves `globalThis.context` to that object and `cfruntimecontext`
  re-reads the property per lookup), and `R2Store` resolving the bucket and the
  Cache per operation instead of holding them.

  It moved nothing. Steady state went from 13 hung invocations per 120-render
  burst to 17 — noise, and if anything slightly worse. Reverted rather than kept:
  an unproven change is survivable, but the comments justifying it asserted a
  cause the measurement rules out, and that is worse than no change at all.

  What the measurement does say is that the hang concentrates in cold isolates.
  It is worst in the first burst after a deploy (38-87% of invocations) and
  settles to roughly 10% plus ~3 a minute of organic traffic. No client-visible
  failure comes with it outside the post-deploy window — every one of 120 renders
  returned 200 while 17 invocations were flagged — so what it costs today is
  billed time and a noisy error dashboard.

### Changed
- **One cache epoch became two, so a code deploy stops discarding the sprites.**
  `DEPLOY_EPOCH` keyed every edge-cache key and rose on every deploy, including
  one that touched only a README — which threw away the cached *inputs* along with
  the cached outputs. The first traffic after any deploy was therefore a burst of
  fully cold renders, each needing ~7 R2 round trips: measured at 470-1050 ms per
  render with 8 of 60 failing, against 107-211 ms and none once warm. It was the
  last case still losing requests after the hang fix.

  They are separate now because they answer different questions. `ASSET_EPOCH`
  keys the R2 resource cache and changes only when the asset pipeline ships a
  client update; `RENDER_EPOCH` keys the finished renders and is `ASSET_EPOCH`
  with the commit sha appended, because a render depends on the assets *and* on
  the renderer — a change to the engine must not keep serving the pixels it
  replaced.

  The asset epoch lives at `r2:ragassets/manifest/epoch`, beside the assets it
  describes, since that is what it is a property of — not of a workflow run and
  not of the repo. `update-assets.yml` is the only thing that overwrites it, and
  does so unconditionally whenever it uploads; `deploy.yml` reads it back, and
  seeds it only when absent, so it can never pin the epoch across an asset change.

  Every fallback resolves to a fresh timestamp rather than to anything reused,
  because the danger is one-sided: invalidating too often costs a cold cache for a
  few minutes, while an asset epoch that fails to change serves last week's
  sprites indefinitely. That asymmetry also retires the shallow-clone guard —
  it existed because the old default (the commit count) silently repeated under
  CI's checkout, and a default that cannot repeat needs no guard.

### Fixed
- **A single transient error disabled rendering on an isolate for good.** Both
  initialisations used `sync.Once`, which latches on *completion*, not on success:
  one failed manifest read left `renderErr` set for the life of the isolate and
  every later render answered "renderer not initialised". That is a latent bug
  that only became reachable once reads could fail — which the timeouts above
  made possible — and it matches the shape of what was left: a handful of 500s in
  the first burst after a deploy and none afterwards, because the poisoned isolate
  was replaced rather than recovered. They latch only on success now, under a
  mutex, so a failure is retried by the next request.

- **Broken paperdolls on visuais: a render could hang forever.** Reported as
  images that fail and come good on a cache-bypassing reload. It was not a stale
  cache — reproduced in a browser with none, 54 of 56 `/image` requests broken on
  first load, while the same URL `fetch`ed as a valid PNG and re-assigning the
  identical `src` loaded it at once. Tailing production during a 60-request burst
  named it: 23 requests killed with *"the Workers runtime canceled this request
  because it detected that your Worker's code had hung and would never generate a
  response"*. A hang yields no status at all, only a connection that dies, which
  is why it reached the browser as a broken image rather than an error.

  Stage tracing located it in one run — a request whose last line was `planned`
  and which never reached `prefetched`. A Go call into the Cache API or an R2
  binding parks the goroutine on a JS promise, and one that never settles parks it
  forever; `Prefetch`'s `wg.Wait()` waits on all of them, so a single wedged read
  hangs the request. The shim's reused wasm instance is what makes it reachable:
  its runtime context belongs to whichever request booted it, so a subrequest can
  be issued against an invocation that ended long ago.

  Every await is now bounded — 5s for one read, 8s for the whole prefetch batch,
  both inside the runtime's own limit so this fails as an error rather than as a
  kill. A timed-out read wraps `fs.ErrNotExist`, which every caller already treats
  as a miss, so the engine reads that key through the ordinary path and the render
  is slower rather than absent. Concurrent renders are also capped at 8 (cache
  hits are not gated), bounding what one 128 MiB isolate carries.

  Cache *writes* were the last unbounded await, and the instrument that replaced
  the tracing found them: `/debug/r2` now reports what is in flight and at which
  stage, and a snapshot caught a render sitting at `encoded` — the stage
  immediately before the render cache is written — for over ten seconds. A write
  parks on a promise exactly as a read does, so both `R2Store.populate` and
  `putRender` are bounded too.

- **Every icon the client never shipped booted the Go runtime.** Static Assets
  defaults to `not_found_handling: "none"`, which sends a miss to the Worker — so
  `/icons/item/400246.png`, `/icons/item/20094.png` and the rest of the absent set
  were billed Worker invocations for requests meant to be free and unmetered, and
  were exposed to the runtime's failure modes; two were caught in the same tail
  throwing "Go program has already exited". A static `404.html` is served instead
  and the Worker is never invoked. Nothing is lost: every path `route()` handles
  is in `run_worker_first`. Staged from `hydrate-assets.sh` as well as
  `stage-assets.sh` — CI has no extracted client and only ever runs the former.

- **Errors were served with an asset's cache headers, and could revalidate into a
  304.** `handleRender` called `SetAssetHeaders` up front, so a conditional
  request could be answered before reading anything. That also stamped
  `Cache-Control: public, max-age=31536000, immutable` and an ETag onto every
  error the render then produced. An explicit `max-age` makes a response storable
  whatever its status, so a browser kept the 500 — and because the ETag hashes the
  query rather than the bytes, it still matched afterwards: the Worker answered
  `304`, and the browser re-served the error body it held. Only a cache-bypassing
  reload escaped it. The EC2 server never did this — it sets the headers with the
  content already in hand — so the bug arrived with the Cloudflare port.

  `api.SetErrorHeaders` and `api.SetMissingHeaders` now own that contract, with a
  test that pins the part that is easy to lose: the validator has to go, not just
  the `max-age`. Errors are `no-store`. A genuine 404 keeps a short TTL, because
  callers treat it as "nothing here" and skip — but it is no longer immutable:
  absence is not permanent, a query-derived ETag would not change when a patch
  added the file, and `effect.ObjectStore.Read` cannot tell absence from a failed
  read anyway. Five minutes bounds both mistakes; a year did not.

- **Renders were never cached, only their inputs.** Paperdolls came back slower
  after the Cloudflare cutover than the EC2 gateway they replaced: measured from
  GRU, an identical `/image` URL took ~160 ms TTFB against ~85 ms to EC2, and a
  first-seen URL 350-550 ms. Production responses carried no `CF-Cache-Status` at
  all, which is the whole story — on a Worker route the Worker runs *in front of*
  the cache, so a response it returns is never stored, and every request
  re-planned, re-read and re-rendered a paperdoll that had been produced seconds
  earlier.

  `R2Store` already caches sprite bytes per colo; nothing cached the finished PNG.
  Now `/image` and `/gif` store their output in the same colo cache, keyed by
  `api.ETagFor(query)` plus the deploy epoch — the same invalidation contract the
  resource cache relies on, so new assets mean a new key rather than a stale hit.
  A repeat is a local read and no wasm CPU.

  The layer matters more than the CPU saving. A colo runs several instances of
  this Worker at once — five, sampled over ten sequential requests to `/debug/r2`
  — each with its own parse caches and its own copy of the 1.44 MiB existence
  manifest, and requests round-robin between them, so the in-isolate LRU only ever
  sees a fraction of the repeats. The Cache API is per-colo, shared by all of
  them, and survives isolate eviction: it is the only layer in the stack that sees
  a repeat as a repeat.

  `handleRender`'s tiers are now ordered by cost, and `setupRender` is no longer
  first: a 304 or a cache hit is answered without downloading and parsing the
  manifest an isolate would otherwise pay for on its first render.

- **The prefetch batch re-fetched sprites the isolate had already parsed.**
  `Prefetch` pulled every key a plan named, unconditionally, so a render whose
  body and head were already in the Manager's LRU still dragged tens of kilobytes
  per key back across the JS boundary for the Manager to discard. This is the
  *different* URL that shares sprites with one already served — every preview on a
  paperdoll grid shares a body and a head — which is exactly the case the render
  cache above cannot help with. `resource.Manager.Cached` (and `SplitKey`, its
  inverse of `Key`) answers what is already held, and `handleRender` drops those
  keys from the batch. The answer is advisory in one direction only: an eviction
  between the probe and the render just sends that key down the ordinary path.

## 2026-09-04

### Added
- **`/effects/stones.json` — the graphic stones.** The *Pedras Gráficas* from
  Malangdo's Loja Fashion are not costumes: a stone goes *inside* a costume
  already equipped in a position, and what it plays is a hat effect — the same
  `.str` system `--effects` already extracts. `--effects` now writes a catalogue
  of them next to `index.json`, keyed by the **stone's** item id (the tradeable
  one a shop lists, not the enchant it becomes), and builds the bundles it names.
  12 of the 29 stones resolve; a stone with no entry means "no preview", which
  the consumer already treats as such.

  The chain is stone → enchant → `HAT_EF_*` → `.str` and the client owns only
  half of it. `HatEffectInfo.lub` maps every `HAT_EF_*` to the file it plays, so
  that half is read live and a client update repaths it (reading it needs
  `HatEffectIDs.lub` loaded into the same Lua globals first, or every row keys on
  `nil` and the table collapses onto one). Nothing in the client links an item id
  to a `HAT_EF_*` — the server does, running the enchant's `hateffect` script — so
  that half is the hand-written `STONE_HAT_EFFECT`, transcribed from rAthena's
  `item_db` and cross-checked against each enchant's own `resourceName` where that
  name is specific rather than the generic `블루크리스탈조각`. Six of its rows are
  confirmed by eye against the extracted textures, because an effect's *name* is
  no guide to what it draws: `HAT_EF_magical_feather` draws hearts (*Corações*),
  `HAT_EF_LJOSALFAR` sparkles (*Cintilação*), `HAT_EF_ResonateTaego` a dragon
  (*Dragão Alado*), `HAT_EF_C_Time_Accessory` a clock face and hand (*Relógios*),
  `HAT_EF_WATER_BELOW4` a pool of water (*Poça d'Água*), and *Fantasmas* is
  `HAT_EF_C_Ghost_Effect`, whose texture is a ghost.

  The 17 that produce nothing split three ways, and the distinction is the point
  of the report. **10 are compiled into the client** — a `hatEffectID` row with no
  `resourceFileName`, so no `.str` exists. Eight of those have no asset at all;
  the other two, *Raios Vermelhos* and *Espaço Digital*, name a played sprite the
  same run already bundles at `/effects/sprites/eff_<id>/`, which the report now
  points at rather than calling them unrenderable — a different bundle shape, so
  not a `stones.json` key as the file stands. **6 are footprints**, a decal
  stamped per footstep out of two `.str` plus placement, which one bundle key
  cannot describe, so they are reported rather than forced into the same shape.
  And *Ventania* declares `HAT_EF_Golden_Aura_TW` in `HatEffectIDs.lub`, then
  gives it no row in any table and ships no `.str`.

### Fixed
- **Every CI deploy stamped the same cache epoch.** `DEPLOY_EPOCH` is baked into
  the wasm binary and forms part of every edge-cache key, so bumping it is how a
  deploy invalidates the colo cache wholesale — the only invalidation available,
  since purge-by-URL is capped at 30 URLs a call and roughly 1,000 a day, and
  purge-by-prefix is Enterprise-only.

  It defaulted to `git rev-list --count HEAD`, which rises on every commit. Except
  under `actions/checkout`, which clones shallow: the count is **1** on every
  commit, so the first CI deploy went out as epoch 1 and every later one would
  have too. The failure is silent in the worst way — the build passes, the deploy
  passes, and a client patch uploads to R2 while the edge keeps serving the bytes
  it already had. `deploy.yml` now passes `github.run_number`, and
  `build-worker.sh` refuses the commit-count default under a shallow clone rather
  than emitting a number it knows is wrong.

- **A `/gif` validator could win a `304` on `/image`.** The Worker tested
  `strings.Contains(ifNoneMatch, etag)` — an unquoted substring match. `/gif`'s
  ETag is `/image`'s with `-gif` appended, so a client holding `"<hash>-gif"` that
  asked for `"<hash>"` matched, and got a 304 for bytes it does not have. The
  server's comparison walks the comma-separated list and compares whole quoted
  entries, which cannot do that; both now share it, in `internal/api`.

- **The two origins published different ETags for identical bytes.** The server
  hashed the embedded `/effect/table` and `/effect/skill-map` blobs to 64 hex
  characters, the Worker to 32. Both now use `api.ETagForBytes`.

- **`/effect/sound` did not fold case on the Worker.** `?file=StormGust` resolved
  on the server and 404'd on the Worker, because the bucket is lowercased on
  upload and only the server's `soundPath` lowercased the token.
  `tools/diff-origins.sh` had no `/effect/sound` case and compared only status and
  bytes, so it could not have caught this — it now compares `Content-Type` too,
  which immediately caught a second one (`.wav` responses briefly going out as
  `application/octet-stream`).

- **`tools/*.sh` had never been executable.** Mode 644 since they were added,
  which never mattered while everything ran as `bash tools/…` locally. The
  workflows invoke them as `./tools/build-worker.sh`; the first CI run exited 126.

### Changed
- **Cutover: `assets.latam-tools.com.br` is served by the Worker.** The hostname
  was an unproxied `A` record straight to the EC2 box, which is why all ~27M
  monthly requests reached the origin and why ~$31 of the ~$50–60/month bill was
  São Paulo egress. It is now a Cloudflare custom domain in front of the Worker,
  and the bill is the $5/month Workers Paid base — everything else sits inside an
  included tier.

  Gated on `tools/diff-origins.sh` against the old origin, still reachable at
  `ragassets.duckdns.org` because Caddy serves both hostnames from the same box:
  **393 of 400 real production URLs come back byte- and `Content-Type`-identical**,
  2 are 404 on both, and 5 differ because the EC2 tree is serving sprites older
  than the ones in the GRF — the Worker is the more correct of the two there.
  Icons still answer `max-age=31536000, immutable`, which is the check that
  matters: it confirms they are still coming from Static Assets rather than the
  Worker, and so are still free and unmetered. `/raw` still answers
  `max-age=300, must-revalidate`.

  **EC2 is deliberately still running.** Rollback is repointing the hostname at an
  `A` record for `18.231.251.11`, DNS-only. It should not be decommissioned until
  a full client patch has run through the new pipeline — as of this entry the poll
  has had nothing to do, so the upload, manifest-rebuild, redeploy and announce
  steps have been exercised only by a dry run.

  Two things surfaced during the flip:

  - **`triggers` is inherited by named environments, and both environments share
    one KV namespace.** Deploying production attached a cron while staging still
    had one, so for a few minutes two pollers were reading and writing the same
    `last_seq` — either could dispatch a patch the other had, or advance the state
    past work neither did. Staging is now pinned to `crons: []`; production is the
    only poller.
  - **Production is the top-level config, not a named environment.** That is
    deliberate: the top-level config owns the custom domain, and an
    `env.production` would be a second Worker under a different name competing for
    the same hostname. So deploying production takes no `--env`, and both
    workflows now map the target name to a flag rather than passing it through.

- **A cleanup pass over the migration** — reuse, simplification, efficiency and
  altitude — with behaviour held fixed by replaying 400 real production URLs
  against both origins.

  The substantive one: `Prefetch` built a 48 MB `MapSource` and its only caller
  discarded the return value, so every key was read twice and the isolate briefly
  held a second copy of the render's whole working set. It is a colo-cache warmer,
  so it now says so and returns nothing — the mutex, the map and the byte budget
  go with it. Alongside: the Worker was inheriting the server's cache budgets
  (144 MiB, inside a 128 MB isolate — now 24/12 MiB); the existence manifest was
  read straight off the R2 binding rather than through the epoch-keyed cache, one
  billed operation and 1.44 MiB per isolate cold start rather than per colo per
  deploy; and `serveObject` hashed a 2–4 MB BGM body before it could answer a
  conditional request, discarding all of it on the 304.

  `parsePatchList` existed twice — in the poll that decides which sequences are
  new and in the applier that decides which to fetch. Drift between them either
  updates nothing or advances `last_seq` past a patch that is then never revisited,
  so it is now one module both import.

- **The "sequence below 1000" guard was measuring the wrong thing.** It tested the
  starting sequence as a proxy for how much work a run would do, which fails in
  both directions: it rejects a legitimate `from=999` and accepts `from=1200` when
  the head has moved to 5000. `tools/apply-patches.mjs` now caps the number of
  archives one run will apply (60, `--max` to override deliberately), which is the
  resource actually at risk.

## 2026-09-03

### Added
- **The service runs on Cloudflare.** Same renderer, two front ends: a Worker
  holding the Go engine compiled to WebAssembly, and Workers Static Assets in
  front of it. Egress was the entire bill — roughly $31 of the ~$50–60/month went
  on São Paulo bandwidth for ~310 GB across ~27M requests — and Cloudflare charges
  nothing for it. Measured on staging, the whole thing lands at about **$5/month**,
  which is the Workers Paid base; everything else is inside an included tier.

  The tiering is a cost decision. Icons are **69% of all traffic** and 95% of their
  URLs repeat, so they are served as static assets, where requests are free and
  unmetered, and never reach the Worker's request budget. Renders are the
  opposite — **93% of `/image` URLs are unique**, so the CDN cannot help and each
  one has to be cheap to compute.

  What makes R2 affordable is that unique URLs do not imply unique reads: the
  sprite files behind them are heavily shared, so `caches.default` absorbs nearly
  everything. Against Cloudflare's own `r2OperationsAdaptiveGroups`, replaying 150
  real production URLs: **0.85 GetObject per render cold** (straight after a deploy
  bumps the epoch), 0.58 partially warm, **0.03 fully warm** — against a 6.47-key
  average plan. Even the cold figure extrapolates to 6.8M operations a month,
  inside the 10M free tier. A design estimate of ~8 gets per render had put this at
  $19–25/month and called R2 the dominant cost; the measurement is 9–260× better.

  Two things about that cache are easy to get wrong, and both are now written down
  where they are relied on: `caches.default` is **inert on `*.workers.dev`**, so a
  hit rate measured there measures nothing; and the cache key carries a deploy
  epoch, because there is no workable purge at this scale.

- **`tools/sync-r2.sh`, and what does not belong in R2.** The renderer's inputs,
  maps, bgm and sounds go to the bucket (~15 GB); icons, illust, effects and raw
  do not — they are 39,241 files and 298 MB served by Static Assets, which caps at
  100,000 files and 25 MiB each. `data/luafiles514` is baked into the binary at
  build time and is mirrored but never read at runtime.

  rclone against the S3 endpoint, not `wrangler r2 object put`: the REST API that
  uses is rate-limited to about 1,200 requests per 5 minutes — measured, the first
  429 landed after 1,327 — which would have put a full sync at roughly 16 hours.

- **CI, and an automated update pipeline.** There was no `.github/` at all. A push
  to `main` now runs both test suites, checks formatting, cross-compiles the
  renderer to wasm, hydrates the static tree and deploys — then asserts that an
  icon still comes back `immutable`, which catches both of the configuration traps
  that cost real money (`run_worker_first` becoming a boolean, and Static Assets'
  `max-age=0, must-revalidate` default reasserting itself).

  The game patches two or three times a day, and updating assets had been a manual
  local extraction followed by a sync. A cron trigger polls the LATAM patch index
  every 10 minutes with a conditional request — 304 in 0 bytes and ~130 ms,
  ~4,380 invocations a month — and dispatches a workflow that unpacks the new
  patches, uploads what the Worker serves, rebuilds the manifest, redeploys to bump
  the epoch, and announces the result. `patch.txt` ships
  `Cache-Control: max-age=3600`, so the poll's fetch has to opt out explicitly or a
  ten-minute poll silently becomes hourly.

  The announcer posts to `#novidades` through the Discord bot REST API, like the
  four sibling projects, but the body is counts computed from what the patch
  actually delivered rather than hand-written changelog prose — and it posts
  nothing when nothing user-visible changed.

  **Not yet rebuilt by the pipeline:** icons, illust, raw, maps, bgm and sounds.
  Those modes need a merged view of the whole client rather than one patch, so for
  now a patch that adds an item updates its sprite but not its icon.

## 2026-09-02

### Added
- **The renderer can serve from an object store.** `internal/render/resource` grew
  a `Source`/`Existence` seam — bytes and existence, separately — with the
  filesystem behind it on the server and R2 behind it on the Worker. The engine,
  the caches and every parser below them are unchanged and unaware.

  Splitting existence out is the point. The renderer probes far more often than it
  reads: resolving a garment alone can test a dozen candidate `act`/`spr` pairs
  before one hits, and each of those is a stat against a local disk but a network
  round trip against a bucket. So `BuildPlan` now resolves a request — every key it
  may touch, plus the three decisions that were being made mid-render by probing —
  before a single byte is read, and `RenderPlanned` renders against that plan.
  `Render` is `RenderPlanned(req, Plan(req))`, one code path, so the golden tests
  still guard the real thing.

- **A baked existence manifest.** 188,153 keys as sorted FNV-1a 64 hashes, 1.44 MiB,
  binary-searched — `cmd/gen-manifest`. It covers the whole tree the Manager can
  read rather than only the three subtrees that are probed today, because coupling
  it to which probes exist would mean a probe added later gets a confident wrong
  answer. It lives in R2 rather than compiled in, so shipping new sprites is an
  upload instead of a redeploy.

- **The extractor reads patch archives.** Three formats it could not: **GRF v1**
  (`0x100`/`0x101`/`0x102`), which is what every `.gpf` patch is — encrypted
  filenames, extension-derived DES, the `compSize`/`compSizeAligned` fixups;
  **`.rgz`**, the loose half of a patch set carrying `System/**`, `RagHash.dat` and
  `Ragexe.exe`; and a **mirrored client directory** presented as if it were an
  opened archive.

  That last one matters more than it sounds. Only `--extract` is correct when run
  against a single patch: `--raw` and `--illust` throw without tables the patch
  does not carry, and `--effects`, `--maps` and `--icons` fail *silently or
  destructively* — `--effects` rewrites its `index.json` from whatever it happened
  to resolve, clobbering the whole catalogue. Letting every mode read a merged tree
  is what makes incremental updates safe rather than a source of quiet corruption.

- **`extract-grf.mjs --robe-index`**, so the robe prune decision can be made from
  a `path → md5` index instead of hydrating 4.5 GB of sprites to re-derive it.

### Changed
- **The cache budgets were counts, and the counts implied 219 MB.** 2000 `.spr` and
  3000 `.act` entries, against measured averages of 41.1 KB across 81,040 sprites
  and 45.6 KB across 102,345 act files — already over budget on the 500 MiB box and
  nowhere near a 128 MB isolate. The doc comment putting `.act` at "~15 KB" was
  stale by 3× and is what made the counts look safe. They are byte budgets now,
  with a 2 MiB per-entry ceiling so one 19.5 MB monster sprite cannot evict the
  entire hot set behind it.

- **No JSON parsing and no `regexp` at startup.** The generated lookup tables were
  352 KB unmarshalled in `init()` — a cost paid on every cold start, and
  `encoding/json`'s reflection is the single biggest obstacle to compiling for a
  WebAssembly target. `cmd/gen-tables` now turns the same committed JSON into Go
  source, so the JSON files stay the reviewable artifact and a client update is
  still a readable diff. `ParseCanvas` lost its regexp for a hand parser.

- **The golden tests stopped skipping.** They passed vacuously in any tree without
  the 16 GB `resources/` directory, which is every fresh checkout — so the one
  safety net guarding a port of the renderer was not running in CI. A minimal
  committed fixture pack now drives them, and they fail rather than skip.

## 2026-08-31

### Added
- **`contains` on `/raw/items.json` — what a box gives you.** Items like
  *[Evento] Artefato Oval Noturno* (107912) are boxes, and until now nothing in
  `/raw` said what came out of them: a catalogue had to join against a
  server-side `item_db` it may not have.

  The client ships the table itself, as compiled Lua bytecode at
  `data/luafiles514/lua files/probabilityinfo/packageitem.lub` — 1,604 boxes
  keyed by the box's own item id, each with its drop list. `--raw` now runs that
  chunk through the same Lua 5.1 VM the other tables use and hangs each list off
  the item row that opens the box, rather than publishing a second id-keyed file:
  `contains: [{ id, prob, group }, …]`. The key is present **only on a box** —
  the other 15,446 rows leave it out rather than carrying an empty array, so read
  it as `item.contains ?? []`.
  1,498 of the boxes land on an item row (the other 106 are keyed by ids
  `iteminfo_new.lub` no longer has), for 13,111 drop rows.

  `prob` is passed through **unnormalized** because the file has no single
  denominator: per-group sums land on 10000 and 20000 (basis points) for the
  gacha-style boxes but on 1, 2, 3, 10… for the fixed-contents ones, and 552
  groups sum to 0. `group` is the sub-pool — a box rolls each group
  independently. Drops are id-only: the client stores a display name inline and
  it is a worse copy of one `items.json` already has (4,776 of the 13,111 rows
  disagree, nearly all because the package table bakes in the `[2]` slot suffix
  that `slots` deliberately keeps apart).

  Read at its full `data/luafiles514/…` path, for the same reason the skill
  tooltips are: the GRF also ships `data/spanish/` and `data/english/` copies and
  the Spanish one is the largest, so a suffix-only lookup wins the wrong locale.
  `--raw` now also refuses to write an `items.json` where fewer than half the
  boxes matched an item — losing the table would otherwise look like a perfectly
  valid file with every box empty. `items.json` grows 8.2 → 9.3 MB raw, ~1.2 MB
  gzipped over the wire.

## 2026-08-29

### Fixed
- **Garment costumes that rendered as the Adventurer's Backpack.** `garment=97`
  (c_scepter) drew a backpack on every class except the 4th ones; so did
  `c_evil_scythe` (79), `c_sakura_wing` (83), `c_giantcatbag_jp_bl` (80) and
  `c_ice_wing` (71), and eleven more garments lost a handful of job slots each to
  the same thing.

  Gravity builds each `data/sprite/로브/<garment>/` folder by copying the
  `모험가배낭` ("Adventurer's Backpack") folder. It swaps in the new garment's
  per-job `.act` files and its folder-root `.spr`, but leaves the **per-job
  `.spr` files** behind as the backpack's. The client never reads them — it pairs
  a per-job `.act` with the folder-root `.spr` — so the mistake is invisible
  in-game. We *do* read them: `GarmentCandidates` offers `{per-job act, per-job
  spr}` before `{per-job act, root spr}`, so every job that inherited a leftover
  composed the garment's geometry over the backpack's pixels. Only the 4th
  classes escaped, because the folders are act-only for them.

  New `extract-grf.mjs --prune-robes <resources-dir>` deletes the leftovers from
  the extracted tree; the `{per-job act, root spr}` pair already in the candidate
  list then takes over on its own, so the resolver is unchanged. **Run it after
  every `--extract`** — it is idempotent, and it works on an already extracted or
  deployed `resources/`. In this client: 2090 sprites across 21 folders.

  A leftover is identified by **content**, never by position. "The root `.spr`
  always wins" would be the easy rule and it is wrong: 201 of the 218 robe folders
  are healthy and many (`c_giant_white_rabbit`, `c_niflheim_key`,
  `c_samba_carnival`) ship genuine per-job image banks that differ from their root
  `.spr` and have to keep winning. The rule is that a content shared by ten or
  more distinct robe folders cannot be any one garment's artwork — eight contents
  appear in 18–20 folders each, the next-largest sharing group is 4, and all eight
  decode to the backpack. Seven of them are that bag drawn for a different body,
  the per-job variants `모험가배낭`'s own folder no longer ships, so matching only
  `모험가배낭/모험가배낭.spr` byte-for-byte would have left ~260 bad slots behind
  — mostly the mounted jobs of `blackcatbag`, `c_traveller_bag` and the like,
  which were showing the *adventurer's* backpack rather than their own.

  Extraction itself was never at fault: the extracted bytes match the GRF.

- **`c_snow_powder` (view 100, *[Visual] Aura Nevada*) is a `.str` effect, not a
  garment.** Its robe folder is pure template — all 267 per-job sprites are
  backpack leftovers and there is no folder-root `.spr` — so once pruned it has no
  artwork anywhere in the client. `drawsNothing` now has a garment branch
  (`GARMENT_TEMPLATE_ONLY`) so `--effects` picks it up, and it resolves
  `efst_snow_powder/ssnnnn2.str` by the ordinary name rule: a 25-layer snowfall,
  now served at `/effects/c_snow_powder/`. `--prune-robes` reports any folder it
  empties, which is how the next one will surface.

## 2026-08-23

### Added
- **`GET /illust/card/{id}.png` — the full-size (300×400) card artwork**, plus the
  `extract-grf.mjs --illust` step that produces it. This is the one item picture
  `/icons` never had: cards all share a single generic inventory icon and a single
  generic description image (their iteminfo resource name is 이름없는카드,
  "nameless card"), so `/icons/collection/4001.png` and `/icons/collection/4302.png`
  are byte-identical. The real art lives in
  `data/texture/유저인터페이스/cardbmp/` and is reached by a different key
  entirely — the client's own `data/num2cardillustnametable.txt`
  (`<item id>#<bmp basename>#`) rather than an iteminfo resource name.

  It is a new route rather than an `/icons` kind because it is an illustration,
  not an icon — 12× the pixel area of the `collection` image, keyed off a
  different table. `/illust/{kind}/` leaves room for the client's other
  illustration folder (`유저인터페이스/illust/`, NPC portraits) without inventing
  a third route; `handleIcon` and `handleIllust` now share one `servePNGByKind`.

  **The name table has to be read by first-hit, not last-hit.** ~190 ids are
  re-pointed at the client's `sorry` placeholder by a block appended to the end
  of the table, and for the 마신의정수 cards that block buries artwork that is
  still shipped; conversely id `4557` names art that was never shipped
  (약화된펜릴카드) before naming art that was (펜릴카드_). So the extractor takes
  the first name that resolves to a real file and never the placeholder. Ids left
  with nothing — 192 placeholder-only, 4 never shipped — are skipped, so they
  `404` instead of serving ~190 copies of the same apology bitmap.

  Card BMPs are also full-bleed artwork with no colorkey, so they are written
  fully opaque (`bmpToPng({opaque: true})`): a magenta pixel in a card
  illustration is part of the picture, not a transparency key.

  1,095 PNGs, ~110 MB. `ILLUST_DIR` points the gateway at the store; like every
  other optional tree, a missing one just 404s.

## 2026-08-22

### Added
- **Skin tone on `/image` — `skinTone=1..4` and `skinColor=RRGGBB`** — a fan-made
  capability, stated as such in the README: Ragnarok Online has no skin-tone
  option, no client or server sends one, and no official sprite ships in more
  than one tone. The ramps are generated here from the sprites' own palettes.
  `skinTone=1` is the untouched original and is byte-identical to omitting the
  parameter. `skinColor` takes a custom colour and builds a full 8-step ramp from
  it, anchored so the colour you pass is the dominant lit midtone — not a flat
  fill. Doram is out of scope and the parameters are ignored there rather than
  erroring.

  Ramps are built in Oklab. Darkening a skin ramp in HSL drags it toward grey and
  purple, because HSL "lightness" is not perceptual; in Oklab the original ramp's
  relative lightness spacing can be preserved, so the sprite keeps its own
  shading and only the tone moves.

- **`cmd/gen-skin-table`** — bakes `internal/render/skin/data/skin_table.json`:
  which palette indices hold the skin ramp, per sprite. Two things make this a
  bake rather than a rule.

  First, the ramp is **not at a fixed palette position, and there is not always
  only one of it**. The Wanderer's default body keeps skin at 48–55; her
  `costume_1` body keeps it at 43–50; `타조원더러_여` carries it at 48–55 *and*
  240–247; and `미케닉_남_1` has no eight-long run at all because it never uses
  the lightest highlight. So the generator maps every palette index carrying a
  canonical skin colour to the ramp step it represents, rather than hunting for
  a single range. 51 body sprites hold skin in more than one place.

  Isolated skin-coloured indices are only accepted when their pixels are drawn
  touching confirmed skin. That is what keeps the mounts out: a poring is pink
  and a toad is brown, and 23 indices across the library match a skin colour
  exactly while belonging to the animal, not the rider.

  Second, and the trap worth writing down: **one palette index means two
  different things**. Index 216 (sometimes 217 or 232) is a hair highlight *and*,
  in most head sprites, the face's specular highlight. No palette swap can
  separate them — the same index has to come out two different colours in the
  same frame. So ~1,800 pixels across the 84 head sprites are identified at bake
  time and repainted individually after decoding. Each carries its position on
  the skin ramp rather than a colour, which is what keeps a hair dye from leaking
  into the face.

  Because a `.spr` is a flat image pool that the `.act` merely indexes, a
  palette-level recolour covers every action, direction and frame at once; the
  per-pixel repaints are keyed by image index, so they do too.

## 2026-08-21

### Added
- **`31089` *Fúria dos Shuras* renders** — the last of the six new costumes still
  invisible, and the only one whose visual is neither a costume sprite nor a
  `.str`. Its accessory sprite is blank by design; what the client draws instead
  is a *second sprite*, `data/sprite/아이템/c홍염의폭렬파동_이펙트` — 27 frames of
  crimson flame, 91 layers, played on a loop at the character's head.
  `/image?job=1&headgear=1500` is no longer byte-identical to a render with no
  headgear, and it is the effect's timeline, not the body's, that now sets the
  animation length.

  The chain is the client's own: `EffectHatItemTable` lists `31089` as a hat
  effect, `HatEFID.HAT_EF_BAKURETSU_HADOU = 47`, `hatEffectTable[47]` points at
  effect `1130`, and roBrowser's port of that effect table has it as
  `type: 'SPR'` — a played sprite with `head: true` and `yOffset: -50`, not a
  `.str`. The renderer uses that offset verbatim; the body's own head attach
  point sits at `-56`, so it lands where the client puts it.

  Nothing is hard-coded to the id. The link is the name: the accessory table's
  value for view `1500` is `_C홍염의폭렬파동`, and the sprite is that name plus
  `_이펙트` under the item sprite folder. It is the only file in the whole GRF
  carrying that suffix, so the rule cannot collide, and a future costume of the
  same kind is picked up without a table entry.

  The same sprite is served as a bundle at `/effects/sprites/eff_1130/` (27
  composited frames + `sprite.json`), so a consumer that plays effects by id —
  the `.rrf` replay viewer — gets it too. That id used to fail to build: the
  ported effect table names it `bakuretsu_hadou/bakuretsu_hadou`, a path this
  client does not ship, and a new `SPR_EFFECT_OVERRIDE` (the SPR side of
  `STR_OVERRIDE`) redirects it to the Korean resource name.

  One trap is worth writing down: `EffectHatItemTable` is **not** indexed by
  `HAT_EF` id. Its keys are a contiguous `1..109` — a flat list of the items that
  have a hat effect — so joining it to `HatEFID` by number yields plausible
  nonsense (`HAT_EF_Blossom_Fluttering` → `20522` *Miaura*, with the item that
  really is `흩날리는벚꽃` one row later, and `31089` → "cloaking"). There is no
  item → `HAT_EF` link in the client's lua at all; it comes from the server.

- **Six more effect-only costumes are served** — `/effects/index.json` goes from
  18 to 24 items, and the unresolved list drops from 12 to 6:

  | item | resource | bundle |
  |---|---|---|
  | `19871` Ritmo do Momento | `음계의오오라` | `decoration_of_music` |
  | `20154` Folhas Outonais | `흩날리는낙엽` | `maple_falls` |
  | `20285` Aura de Amatsu | `흩날리는벚꽃` | `blossom_fluttering` |
  | `31091` Chuva Dourada | `c골드샤워` | `gold_shower` |
  | `31092` Chapéu do Coelho Elegante | `토끼리본모자` | `rabbit_aura` |
  | `410231` Chá das Maravilhas | `Teaparty_Wonderland` | `teaparty_wonderland` |

  These are the costumes whose effect folder is romanized, so `efst_<res>` can't
  find it. The picks are not guesses from the folder name: the client ships
  `HatEffectInfo/HatEffectInfo.lub`, which maps every `HAT_EF_*` id to the exact
  `.str` it plays, and each of the six is that table's own answer. Loading it
  needs `HatEffectIds.lub` in the same Lua globals first, or the table's keys
  come back unresolved and it looks like a one-entry file.

  That table also settles the folders holding more than one `.str`, which is why
  `흩날리는낙엽` takes `maple_falls.str` and not the `dandan1.str` sitting beside
  it. Each bundle was checked against its textures before landing: `maple_falls`
  is an autumn maple leaf, `blossom_fluttering` a cherry petal, `gold_shower` a
  coin in five rotation frames, `decoration_of_music` musical notes,
  `rabbit_aura` a rabbit face and a carrot, `teaparty_wonderland` a teapot and
  the four card suits.

  The six that stay unresolved have nothing to serve: `20535` *Holograma
  Futurista*, `20950`/`24422` (the Sura level auras) and `31819` *Capacete de
  Dullahan* have an empty `resourceFileName` in the client's table, `31089`
  *Fúria dos Shuras* isn't in it at all, and `400149` *Aura de Betelgeuse* names
  `efst_black_thunder/ros2023_f.str` — which this client's GRF does not ship.

- **Every `type:"SPR"` effect now builds a bundle** — the `--effects` skill-SPR
  step went from 60 built / 9 unresolved to **68 built / 0 unresolved**, and the
  ninth (`145`) moved to the STR set. Four separate causes, none of them the same
  bug:

  | ids | why it resolved to nothing | fix |
  |---|---|---|
  | `1130` | the ported name is another client's | `SPR_EFFECT_OVERRIDE` (above) |
  | `ef_mandragora_attack`, `ef_hydra_attack` | `"../npc/x"` walks out of the effect folder, and the GRF is a flat name list — a path still carrying `..` matches nothing | collapse the `..` before the lookup |
  | `ef_odium_attack`, `ef_drosera_attack`, `ef_mavka_attack`, `ef_entweihen_attack` | the same, plus this client keeps only two of the six under `npc/` | fall back to the Korean monster folder, same basename |
  | `683` `EF_POK_WHITE` | upstream typo (below) | `EFFECT_PART_FIXUPS` |
  | `145` `EF_SHOCKWAVE` | published as a sprite no client ships (below) | restored to `STR` |

  Both table corrections live in a new `EFFECT_PART_FIXUPS` in
  `tools/gen-effect-tables.mjs`, keyed `"<id>#<partIndex>"` and shallow-merged
  over the part, so each is a minimal delta from upstream rather than a copy of
  the entry. A key that stops matching fails the build, so an upstream fix
  surfaces instead of quietly doing nothing. Regenerating changes exactly those
  two effect ids and leaves `skill_map.json`, `effect_funcs.json` and
  `effect_provenance.json` byte-identical.

  `683` *Happy White Day Banner* names its sprite in `\xHH` escapes and one byte
  is wrong — `\x5f` (an underscore) where `\xad` belongs — so 폭죽_화이트데이
  ("firework, White Day") came out a byte short and matched nothing. The sibling
  banners (`682` 러브, `684` 생일, `686` 크리스마스) are intact. The rebuilt bundle
  renders "Happy White Day!" across 22 frames, which is its own proof.

  `145` *Shockwave Trap* was the odd one: roBrowserLegacy replaced the classic
  `STR` entry with an `SPR` one naming a sprite that is in no GRF, and left the
  original commented out directly above it — same `file`, `wav` and
  `attachedEntity`, so `type` is the entire difference. This client ships
  `data/texture/effect/shockwave.str` (60 fps, 74 keyframes, five textures), so
  the entry is restored to `STR`: `/effect/table` and `/effect/str?file=shockwave`
  answer for it now, and the table's STR count goes from 251 to 252.

### Changed
- **`spriteBlank` means "renders as nothing", not "the `.act` is blank"** — a
  blank `.act` with a hat-effect sprite behind it is no longer flagged, because
  `/image` draws it. `/raw/items.json` goes from 13 flagged items to 10: the
  three rows that share view `1500` (`31089` *Fúria dos Shuras* plus two unnamed
  ones) become ordinary renderable costumes. For the same reason `31089` stops
  being an effect-only costume — the `--effects` unresolved list drops from 6 to
  5 and `/effects/index.json` is byte-identical.

### Fixed
- **Two costumes were serving the wrong `.str` of their folder** —
  `c_sakura_fubuki` (`480296`) was built from `cherryblossoms.str` and
  `c_swirling_flame` (`480131`) from `vortexf.str`; the client's hat-effect table
  names `sakura_fubuki.str` and `vortexf2.str`, and no client table references
  the two files we were using. Both bundles are rebuilt.

  `vortexf.str` is the clearer of the two: it references a texture the GRF no
  longer ships, so it extracted as "7 textures (1 missing)" and one of its four
  layers drew nothing at all. `vortexf2.str` extracts clean at 3 layers / 6
  textures, with pixel-identical flame frames. For the sakura the textures tell
  it: `cherryblossoms.str` carries a blossom-branch garland, while
  `sakura_fubuki.str` is four tumbling petal shapes plus the flower — a petal
  blizzard, which is what 桜吹雪 means and what the costume is called.

- **`rabbit_aura` no longer publishes a frozen animation** — `toto.str` carries
  `maxKey = 1835102790` in its header for an effect whose last keyframe is 180,
  so a viewer looping on it would never appear to move. An implausible header
  value now falls back to the last keyframe. It is the only one of the client's
  258 effects that needs it; every other `effect.json` is byte-identical.

## 2026-08-20

### Fixed
- **A Korean sprite name that starts with an ASCII letter no longer decodes to
  mojibake** — `decodeClientString` only tried EUC-KR when the string had no
  Latin letter at all, and the client's accessory/robe name tables prefix every
  Korean sprite name with `_C` (`AccNameTable[1500] = "_C홍염의폭렬파동"`). The
  `C` sent all of them down the CP1252 path, so they came out as
  `_CÈ«¿°ÀÇÆø·ÄÆÄµ¿` and matched no item resource name: the reverse lookup that
  recovers a costume's view when `ClassNum` is 0 simply missed. 94 of the 3,513
  name-table strings were affected; in `/raw/items.json` **8 items gain a
  `spriteView`** (`31089` *Fúria dos Shuras* → 1500, `5979` → 1380, `20457` →
  1461, …) and **82 gain a `viewKind`**. None lost either.

  The charsets genuinely overlap, so "EUC-KR decoded cleanly" is not enough to
  decide on: `ÇÃ` is a valid Hangul double byte, and a decoder that trusts a
  clean read turns `AÇÃO` into Korean. The tie-break is the *other* reading —
  real accented text is letters all the way through and never stacks three in a
  row, while EUC-KR read as CP1252 spills long runs of symbols.

### Added
- **`spriteBlank` on `/raw/items.json`** — 13 items resolve a view whose sprite
  is there but draws nothing: every layer of the `.act` is tinted alpha 0, which
  is how the client says "this costume's visual is an effect, not a sprite". The
  renderer honours that (it skips alpha-0 layers, like zrenderer and the client),
  so `/image?headgear=1500` correctly comes back byte-identical to a render with
  no headgear at all. Only accessories do this — not one of the client's 77,774
  robe `.act` files is fully transparent.

  Without the flag the decode fix above would have *cost* two working costumes:
  `5979` *Penas Encantadas* and `20457` *Penas Coloridas* are served today as
  `.str` effects (`angel_fluttering`, `feather_fluttering`), and a consumer that
  reads their new `spriteView` as "renderable" would swap a working effect for an
  empty image. `--effects` applies the same test, so `/effects/index.json` is
  byte-identical to before this change.

  `31089` *Fúria dos Shuras* and `31091` *Chuva Dourada* are still not visible
  anywhere: their blank sprite has no `.str` behind it either. The client plays
  `data/sprite/아이템/c홍염의폭렬파동_이펙트` (1 action, 27 frames, animated
  alpha) — a sprite effect, which `/effects/sprites/` can already carry but the
  costume catalogue has no field for yet.

## 2026-08-15

### Added
- **`/raw/mobs.json` now carries `res` and `mres`** — the 4th-job resistances,
  which the RagnaPlace API exposes on no monster at all (confirmed by dumping a
  full raw record for 21360). They come from a new second source,
  `tools/crawl-divine-pride.mjs`, which is the only public database that
  publishes them per server.

  The gap was not cosmetic. Downstream, latam-ro-calc's monster importer
  correctly refuses to invent a value it has no source for, so every monster
  added since the RagnaPlace migration landed at `res 0` / `mres 0` — 368 of the
  459 in that database. A level 224 MVP therefore simulated as having *no*
  resistance: measured against a recording, non-critical damage came out at
  **~3.3×** what the server actually dealt, dropping to 1.23× once the real
  values were filled in by hand.

  Both fields are **nullable, and `null` is not `0`**. Of the 2,724 records,
  2,570 publish a real `0` — correct for any pre-4th-job monster, Baphomet
  included — 136 a non-zero value, and 18 `null` for "no usable divine-pride
  data". Every one of the 136 belongs to a level 200+ monster, which is the
  shape you would expect and a decent sanity check on the whole run.

  Conflating zero with unknown is the bug, so the pipeline keeps them apart end
  to end: a stat block that parses but carries no Res row is a hard error, not a
  null, precisely because it would otherwise be indistinguishable downstream from
  a monster nobody has data for.

  divine-pride has three separate ways of saying "no data", and each had to be
  told apart from a genuinely broken page. An unknown id answers **HTTP 200**
  with a "Monster not found" page rather than a 404. A monster it lists but has
  no numbers for renders every cell as `?` titled "We don't have this yet" and
  ships no per-server blocks at all — 25239 `C4_SASQUATCH`, which stopped the
  first full crawl 33 pages from the end. And ten monsters get a stat block that
  is simply blank: level 0, 0 HP, every stat 0. Six of those ten (2504-2509, the
  Byalan mobs) have perfectly good RagnaPlace records, so taking the zeros at
  face value would have asserted "no resistance" on the strength of an empty
  page. 0 HP alone is not the test, either: 1210 and the twelve
  Agni/Varuna/Vayu/Chandra spirits carry 0 HP with a real level and RagnaPlace
  independently agrees, so the test is level 0 *and* 0 HP.

  Authority is split rather than shared. RagnaPlace stays the source of the
  record's identity and its **pt-BR name** — it is the LATAM client's own
  vocabulary, and divine-pride serves the Korean one (21360's page title is
  `슐랑`). divine-pride is the source of the resistances and nothing textual.

  **The detail that would have silently ruined this**: a monster page renders one
  stat table per server/episode, each in a
  `<div class="alternatestats" id="alternatestats_<SOURCE>">`. LATAM is
  `alternatestats_default`, and it is *not* the first in the DOM — Poring's page
  runs iRO, kRO, twRO, vnRO, then default. The blocks genuinely disagree (iRO's
  Poring: 60 HP and 13–16 attack; LATAM's: 55 and 7–8), so a positional selector
  yields another server's monster with no visible symptom. The parser selects by
  id and raises rather than falling back, and a test asserts both that the LATAM
  block is picked *and* that renaming the first block changes the answer.

  Everything both sources publish — level, HP, DEF/MDEF, the six base stats,
  race, size, element and element level — is cross-checked, and a disagreement
  **fails the run without writing the file**, reporting both values. Neither is
  silently preferred: a divergence means either the crawler broke or the
  databases genuinely differ, and only a human can tell those apart. Across the
  catalogue this surfaced **82 disagreements on 39 of 2,710 monsters**, each now
  reviewed and recorded in `tools/dp-divergences.json` with its evidence. An
  entry matches only while both recorded values still hold, so a re-review is
  forced the moment either source moves.

  The largest cluster is worth stating outright, because it is a correction to
  data this repo has been publishing all along: RagnaPlace reports
  `propertyLevel: 1` for **all 20** `E_*`/`EVENT_*` event-clone MVPs. On the 13
  whose base monster can be identified, divine-pride's value is exactly the
  base's — and the two sources already agree on the base (2100 E_BAPHOMET2 → 1039
  Baphomet, Dark 3 on both; 2104 E_DARK_SNAKE_LORD → 1418, Ghost 3 on both; and
  so on). A uniform `1` across clones whose bases span levels 1–4 is a default,
  not data, so those 20 rows now publish divine-pride's element level. That is
  the **only** pre-existing field this change touched; every other value in
  `mobs.json` is byte-identical to before, and `res`/`mres` are appended so no
  existing key moved.

  A ledger entry can also carry `"resistances": "unknown"`, which publishes
  `res`/`mres` as null for that monster instead of divine-pride's number. Four
  records need it (2501 CORNUTUS_H, 2502 DEVIACE_H, 2503 HYDRA_H, 3819
  E_MAGIC_PLANT): divine-pride's page for each is a dummy — level 1, 10 HP,
  novice-tier stats — describing something other than the monster RagnaPlace has
  real data for, so its `0` is not a measurement of anything. Their true
  resistance is almost certainly 0 given their level, which is exactly why the
  distinction is worth keeping: the file should say what it knows, not what it
  can guess.

  `attack` is deliberately excluded from that check: RagnaPlace returns the
  database's raw attack and divine-pride the computed renewal range (Baphomet
  `2520` against `2,721 - 3,981`), so they are different quantities and comparing
  them fires on ~95% of the catalogue, burying the real findings. Race is
  normalised before comparing for the same reason — kRO renamed Demi-Human to
  `Human` and laro-pt leaks `fantasma` for `Formless` on 449 rows. divine-pride
  independently confirms both are label drift, not data drift.

  The crawl is a full pass over a third party's site, so it is serialised with a
  delay, walks the ids in `mobs.json` rather than the client's ~4600 sprite ids
  (sparing ~1900 pointless requests), and caches every parsed record for 30 days
  in `_scratch/dp-cache.jsonl` — an interrupted run resumes and a re-run is
  nearly free. `tools/scrape-mobs.mjs --merge-only` re-folds a fresh crawl into
  the existing `mobs.json` without touching the RagnaPlace API, so refreshing the
  resistances no longer costs that key's whole quota.

  divine-pride served the LATAM block anonymously throughout, so no login is
  needed; the old `.dp-cookies.json` path is still supported and now fails with
  an actionable message on an expired session or a 401/403 instead of producing
  a silently empty scrape.

  21360 Schulang (res 205, mres 368) and 21361 Twisted God Freyja (res 249, mres
  499) are the regression cases, and both now carry exactly those values in the
  published file. 21361 is the control: its def/mdef/res/mres match, to the
  number, the record an older divine-pride scraper produced before the migration
  removed it.

  The test fixtures are **written rather than scraped**: checking in copies of
  divine-pride's page source would redistribute their markup under this repo's
  MIT licence, so the tests build the minimum structure the parser keys on. The
  numbers are game facts; their expression of those facts is theirs. Synthetic
  fixtures cannot notice the site changing underneath them, so the same file
  carries four **opt-in live checks** — `DP_LIVE=1 node --test
  tools/crawl-divine-pride.test.mjs` — that fetch four real pages and assert the
  written fixtures still describe reality, including that the LATAM block is
  still neither first nor identical to the first. Plain `node --test` stays
  hermetic and skips them.

## 2026-08-13

### Added
- **`/raw/skills.json` now carries each skill's `maxLevel`.** It is what makes
  the `delay` arrays below readable — the client's window prints one row per
  level, and the arrays themselves don't reliably say how many that is.

  The value is the client's `MaxLv`, read from `SkillInfoz/SkillInfoList_data.lub`.
  That file is the trap: the GRF also ships an un-suffixed `SkillInfoList.lub`
  that parses cleanly, holds the same field and agrees on every `MaxLv` — while
  being a **stale copy of the merged table**, one skill short (5383 Invocação do
  Abismo). The live client builds `SkillInfoList_data` and folds the localized
  `SkillInfoList_ptBR` names into it at load time, which is why the numbers now
  come from the former and the names still come from the latter.

  Reading it needed the Lua VM to grow real control flow: `_data.lub` ends with a
  guarded `for k,v in pairs(…)` merge, the only branching in any data chunk the
  extractor runs, and `JMP` had until now been a deliberate no-op. `JMP` moves
  the pc, `TEST` follows Lua truthiness (`0` and `""` are true), and `TFORLOOP`
  ends its loop immediately because the iterator would come from a call and calls
  stay no-ops — so the chunk's *own* table is what gets read, never the
  `SKILL_INFO_LIST` its unrun merge targets. Three VM tests pin that down, and
  every other `/raw` table came out byte-identical afterwards.

  1,558 of 1,558 skills carry a max level. Six unreleased ones carry the client's
  own `MaxLv: 0` (`null` would mean no row at all), and the tooltips corroborate
  the rest: of the 1,179 that spell out a *Nível máximo*, 1,178 match, the lone
  exception (2535 Loja de Compras, `2` against a tooltip saying `1`) being the
  same wording drift between client tables the descriptions already showed.

- **`/raw/skills.json` now carries each skill's cast and delay times (`delay`).**
  The client grew a *Conjuração e Espera* window — Fixa, Variável, Pós and
  Recarga, one row per skill level — and the numbers behind it ship in
  `SkillInfoz/SkillDelayList.lub`, a table nothing extracted until now. It is the
  only automated source for them that is LATAM's own: the tooltip text says what
  a skill does but never how long it takes, and external databases are keyed to
  their own server's balance, not this one's.

  `delay` is `{castFixed, castVariable, afterCast, cooldown}` in **milliseconds**
  (the client's `SkillCastFixedDelay`, `SkillCastStatDelay`,
  `SkillGlobalPostDelay` and `SkillSinglePostDelay`), each a per-level array
  published **verbatim** — index `N-1` is level `N`, trailing zeros kept, nothing
  padded. Array length is deliberately *not* normalised to `maxLevel`: it usually
  matches (2,733 of the 3,044 columns), but 258 are padded past it and 53 stop
  short — 52 of those a single value meaning "same at every level", one (399
  Ataque Vital) five values for ten levels — so normalising would bake a guess
  about that last case into every consumer. 939 of the 1,558 skills carry timings; the rest (passives, and
  entries whose row the client left empty) keep `delay: null`, and a single
  missing column stays `null` rather than `[0]` so it can't be read as an actual
  zero delay. The id universe and every existing field are unchanged.

  Spot-checked against the client: Grito de Guerra (155) comes out
  300/1000/1000/30000 ms, exactly the 0.3s / 1s / 1s / 30s the window prints, and
  Nevasca's variable cast climbs 4.5s → 6.3s across its ten levels. The run now
  also fails outright if fewer than a quarter of the skills come back timed, the
  same guard the descriptions have. `SkillFlag` (8 skills) is dropped: its values
  are `SKFLAG_*` constants no shipped lua file defines.

- **`/raw/skills.json` now carries each skill's pt-BR `description`.** The table
  was `{id, name}` only, so the one place the client spells out what a skill
  actually does — its in-game tooltip — had no automated path out of the GRF at
  all. latam-ro-calc's `skill-meta.generated.ts` came from a single hand-run
  extraction in July 2026 and has been maintained by hand since, which meant any
  skill it never catalogued (Fúria Solar 435 and Fúria Lunar 436, the two that
  prompted this) simply had no text to write a formula from. The usual external
  references answer 403/402 to anything automated, and divine-pride and the Sigma
  blog disagree with each other and with LATAM, so the client's own pt-BR text is
  the source of truth here.

  The text is **raw**, exactly like `items.json`: `^RRGGBB` colour codes and line
  breaks preserved, nothing reflowed. Skills whose tooltip the client ships empty
  or doesn't ship at all keep `description: null` and stay listed — 283 of the
  1,558 (149 empty blocks, 134 with no entry), so the id universe is unchanged.

  Two traps are pinned down in code, both of which produce plausible-looking
  wrong output: the tooltips are read from `SkillDescript.lub` at its **full**
  `data/luafiles514/…` path, because the GRF's `data/spanish/` copy of that same
  file is the largest of the three and a suffix-only lookup returns Spanish; and
  the run now fails outright if fewer than half the skills come back described.
  `name` is untouched, and the descriptions corroborate it: each tooltip opens
  with the skill's own name, and 1,255 of the 1,275 match the published `name`
  exactly — the 20 that differ are wording drift between the two client tables
  ("Passos de Salamandra" / "Passos da Salamandra"), not a mispairing. The
  contested 5471/5473 pair agrees.

## 2026-08-11

### Added
- **`/raw/*` serves the client's data tables, making this the single source of
  truth for game-file extraction.** `extract-grf.mjs --raw resources/raw` writes
  `items.json`, `jobs.json`, `skills.json`, `randomopt.json`, `status.json`,
  `classes.json` and `hair.json`, and the gateway serves them at
  `/raw/<name>.json`. Until now latam-ro-calc, latamvisuais and ragreplaystats
  each carried their own fork of the GRF reader and the Lua 5.1 VM and extracted
  the client separately — four passes over a 4.3 GB GRF after every client
  update, four things to fix when a `.lub` shifts. They now download these tables
  and reshape them locally.

  The tables are a deliberately *faithful* projection of the client rather than a
  curated one: per-consumer naming overrides, the `[3]` slot-suffix formatting
  and slot bitmasks stay in each consumer's own sync step. Two consequences worth
  knowing: item `name` is the **bare** identified name with `slots` kept
  separate, and items with no display name are kept with `name: null` because
  ~640 of them still carry a renderable `view`. Each consumer's existing data
  files were verified to rebuild byte-identically from these.

  Items also carry **`spriteView`** and **`viewKind`** alongside the raw
  `ClassNum` in `view`. Newer costumes ship `ClassNum: 0` and keep their real
  view only in the client's accessory/robe name tables — 228 items in the current
  client — so a costume catalogue built on `view` alone silently drops them, and
  a few items' sprite lives in the *other* table from the one their equip slot
  implies. `--effects` already resolved both to decide what it could render;
  `items.json` now publishes them instead of leaving every consumer to pin the
  exceptions by hand.

### Changed
- **`mobs.json` moved out of the repo to `/raw/mobs.json`.** It was the one
  committed data file here; it now lives in the gitignored `resources/raw/`
  alongside the extracted tables, so all published data has one delivery path.
  Consumers that fetched it from `raw.githubusercontent.com` should switch to
  `https://assets.latam-tools.com.br/raw/mobs.json`. `tools/scrape-mobs.mjs`
  writes to the new location by default. Regenerating it costs a full
  rate-limited walk of the RagnaPlace API, so the deployed copy is the one to
  keep — a checkout no longer carries it.
- **`/raw` is the one endpoint that is not immutably cached.** Everything else
  here is content-addressed by its `ETag`, but these tables change at a stable
  URL whenever the client does, so they are served with
  `public, max-age=300, must-revalidate` instead of the year-long immutable
  policy. `ETag`/`304` and wildcard CORS are unchanged.
- **Caddy now compresses `/raw/*`.** These tables are the only text this host
  serves — `items.json` is 8.2 MB raw and ~1.1 MB gzipped, fetched by three
  projects on every client update. The `encode` directive is scoped to `/raw` on
  purpose: every other response is already-compressed image, audio or map bytes.
  Requires redeploying `caddy/ragassets.caddy`.

## 2026-08-10

### Fixed
- **Garments that share one image bank no longer render ~28px too high.** Four
  costumes (`wing_of_angel_move` / view 61, `천사날개` / 1,
  `c_papilio_ulysses_feather` / 85, `c_giant_white_rabbit` / 98) ship a complete
  `.act`+`.spr` pair at their folder root next to per-job `.act` files that have
  no per-job `.spr` — the root `.spr` *is* their shared image bank. Garment
  resolution only accepted same-folder act/spr pairs, so for any job without a
  per-job `.spr` the per-job act was rejected and the root pair matched instead.
  The root act is not a player-body act (frame 0 sits at `y=-62` vs `y=-34` for
  `초보자_남`), so the wings floated up by the head on every class and every
  rotation. `GarmentCandidates` now returns act/spr *pairs* rather than shared
  bases and offers each per-job act over the folder-root image bank before the
  root act is considered. Worst case was view 61, broken on 171 of 177 jobs; the
  other three were broken only on the 4th classes that lack a per-job `.spr`.
  No other garment changed — every other layout already matched a same-folder
  pair or reached the equivalent split-path fallback.

## 2026-07-12

### Added
- **`/effect/skill-map` entries now carry a resolved `wav` array.** Most
  3rd/4th-class skill effects have no `wav` in roBrowserLegacy's `EffectTable`
  (only ~435 of ~1127 rows do), so those skills were silent in the replay
  viewer even though `/effect/sound` already served their audio under the
  right name. `tools/gen-effect-tables.mjs` (`resolveSkillWav`) now derives
  candidate sound names per skill — the effect's table `wav`, its STR `file`
  base name, then the skill's own SKID constant (whole and job-prefix-stripped,
  e.g. `RA_WUGSTRIKE` → `wug_strike`, `WL_JACKFROST` → `jack_frost`) — and keeps
  only names verified against the extracted `data/wav/` tree
  (`resources/sounds/index.json`), so every value is guaranteed servable and
  never fabricated. Skills with no `effectId` at all in roBrowserLegacy's table
  (e.g. Windhawk's `WH_HAWKRUSH`/`WH_GALESTORM`/`WH_CRESCIVE_BOLT`) now get a
  `wav`-only entry synthesized purely from the SKID guess. 380 of 683 skills
  now resolve a sound (up from the 179 that already had a table `wav`), with no
  regressions — every skill whose effect already had a servable table `wav`
  still resolves to that exact same name. Backward compatible (`wav` is
  additive); the sibling `ragreplaystats` will read it directly and drop its
  client-side STR-name/hardcoded-map fallback.

### Investigated
- **The reported "sound deploy gap" isn't a deploy issue.** `/effect/sound?file=wh_hawkrush`
  404s, but that's because the client GRF only ships `data/wav/effect/wh_hawkrush.wav`
  (confirmed via a direct GRF listing) — `effect/wh_hawkrush` already returns
  `200` today, and the deployed `SOUNDS_DIR` tree matches `resources/sounds/`
  exactly (2678/2678 names, byte-for-byte the same set on prod and locally).
  The real fix is the `wav` field above, which resolves Windhawk's skills to
  `effect/wh_hawkrush` etc. — the correctly-prefixed real path — instead of a
  bare guessed name that was never going to exist.

## 2026-07-11

### Added
- **`GET /effect/sound?file=<name>` serves skill/effect/monster sound-effect
  audio** so the replay viewer can play the "swing" of Bash, the Frost Diver
  freeze, portal whoosh, heal chime, monster death cries, hit sparks, etc. It is
  the audio counterpart of the `wav` field the `/effect/table` rows already carry
  (435 references → 304 unique names): the client resolves a skill to its
  effect(s), reads each row's `wav`, and fetches it here — no new mapping. `<name>`
  is a `data/wav/`-relative path without the `.wav` extension, exactly as the table
  stores it (`effect/ef_portal`, the bare `_heal_effect`). Same immutable-cache /
  wildcard-CORS / `ETag` headers as `/bgm`; a name the client GRF never shipped
  returns `404` (the viewer treats that as "no sound" and skips it — a wrong sound
  is never served). `GET /effect/sound/index.json` lists the names present.
- **`extract-grf.mjs --sounds <out-dir>`** extracts the whole `data/wav/` tree
  (every name a `wav` field can reference, `%d` variants included) into `<out>/`,
  mirroring the GRF paths. Standard PCM wavs are copied verbatim; the handful
  stored as **MS/IMA ADPCM** (which some browsers can't decode) are transcoded to
  16-bit PCM, so the tree is uniformly browser-playable under one `audio/wav`
  Content-Type. Current client: **2678 sounds written, 6 transcoded from ADPCM, 1
  corrupt GRF entry skipped**; writes `index.json`. Served via the new `SOUNDS_DIR`
  env (`docker-compose.yml` mounts `resources/sounds` at `/sounds`).
- **Coverage: 296 of the 304 table `wav` names resolve** (293 concrete + all three
  `%d` families: `ef_firearrow`/`ef_icearrow` 1–3, `_hit_fist` 1–4), verified live
  end-to-end (browser `decodeAudioData` succeeds on PCM, both ADPCM formats, and
  Korean names). 87 of those are Korean names the effect table stores as raw
  **EUC-KR bytes** rendered one-per-rune; the resolver retries a miss under the
  decoded Hangul path (`effect.EUCKRReinterpret`), reproducing how the real client
  matches them. The 8 that stay silent are genuinely absent from this client's GRF
  (or reference an `effect/`-prefixed path that exists only bare — a client-data
  quirk the real client would also `404`); the resolver never strips/adds the
  prefix. The `wav` field was already emitted by `gen-effect-tables.mjs`, so no
  table regeneration was needed.

## 2026-07-07

### Changed
- **Full GRF re-extraction against the updated client.** The client `data.grf`
  (and `System/iteminfo_new.lub`) picked up newly-added items, so every served
  asset tree was rebuilt from the current GRF:
  - **Icons** — item `15792` / collection `15793` (up from ~`15189` at the June
    baseline, ≈ +600 new items), skill `1194`, job `282`, status `459`, ui `128`.
  - **Core sprite/palette/imf/luafiles514/texture-effect** data (used by the
    in-process renderer and `/effect/*`): 208,071 files re-extracted, 12,171 of
    them DES-decrypted.
  - **Effect-only costume + map-effect bundles** (`/effects/*`): catalogue of 23
    costume bundles plus 3 sprite effects; the level-aura / EXE-bound costumes
    remain unresolved by design (no derivable `.str`).
  - **World maps** (`/maps/*`): 922 maps extracted (17 ground-mesh-less
    server/template maps skipped), 272 with fog, 289 with in-world effects.
  - **Per-map background music** (`/bgm/*`): 1081 map→track mappings, 183 unique
    tracks.
- **Regenerated the baked resolver tables** (`gateway/internal/render/resolve/data/`)
  from the updated client `.lub` so the newly-added equipment resolves for
  `/image` rendering. Dumped via the 32-bit lua5.1 path + `cmd/gen-resolver`;
  a clean additive change (43 insertions, 0 removed): 6 new headgears
  (`2866`–`2871`) and 2 new garments (`323`/`324`) in `tables.json`, plus 30 new
  `layer_priority.json` entries. `accname=2853 robe=323 weapon=101 jobname=5011
  istoplayer=219 layerPriority=559`. Requires the gateway rebuild+redeploy below
  (the tables are `go:embed`ed).

## 2026-07-06

### Changed
- **Production no longer uses Docker.** The EC2 host now runs everything as
  native systemd services: the gateway is built on the server with the Go
  toolchain (installed at `/usr/local/go`) and runs as `ragassets-gateway.service`
  (port 8080, `GOMEMLIMIT=500MiB`, `MemoryMax=600M`), and Caddy is installed from
  its official apt repo as `caddy.service` reading the repo `Caddyfile` from
  `/etc/caddy/Caddyfile`. The existing Let's Encrypt certificates were migrated
  out of the old `caddy-data` volume, so no re-issuance occurred. The `short`
  URL shortener (already a native systemd service on port 8081) is unaffected —
  Caddy now reaches both apps via `localhost` instead of the compose network /
  `host.docker.internal`. Docker Engine was purged from the instance, freeing
  ~4 GB of disk and ~370 MB of RAM.
  - `docker-compose.prod.yml` is gone; the `Caddyfile` now targets
    `localhost:8080` / `localhost:8081`. `docker-compose.yml` and
    `gateway/Dockerfile` remain for local development only.

## 2026-07-04

### Changed
- **Broadened `/effect/skill-map` from 63 to 488 skills** so modern skills render in
  the `.rrf` replay viewer instead of showing no effect. The client resolves a
  skill's visual via `skill-map[skillId] → {effectId?, hitEffectId?, groundEffectId?}`,
  but the table only covered classic 1st/2nd-job skills, so anything 3rd-job or newer
  (Arrow Storm, Chain Lightning, the 4th-job classes…) mapped to nothing.
  - **Source switched to [roBrowserLegacy](https://github.com/MrAntares/roBrowserLegacy)**
    (`SkillConst`/`SkillEffect`/`EffectTable`), whose `SkillEffect` covers ~1000 skills
    vs. the ~63 in the old vthibault/roBrowser port. The client's own
    `skilleffectinfolist.lub` was evaluated but is **not** the full table — it holds
    only ~66 scripted `KO_*` skills; every other skill's visual is hardcoded in the
    packed client EXE, so roBrowserLegacy's reconstruction is the usable source.
  - Both `skill_map.json` and `effect_table.json` are regenerated from the **same**
    Legacy source, because the effect-id numbering shifted between roBrowser versions
    (~130 of 318 ids differ) and the two tables only agree within one source. Skill
    ids are the AEGIS/packet ids the client sends (match rAthena; verified `SM_BASH=5`,
    `WZ_STORMGUST=89`). `effect_table.json` grew 318 → 752 effect ids.
  - `tools/gen-effect-tables.mjs` was rewritten to evaluate the Legacy **ES** modules
    (strip imports, stub renderer deps, bind the real `SkillConst` so `SkillEffect`
    keys resolve to numeric skill ids), fold multi/named/function effect values down
    to the single-numeric-id contract, and apply a small validated override for four
    skills Legacy leaves empty but its `EffectTable` still defines (Safety Wall,
    Brandish Spear, Auto Counter, Chain Lightning). Deterministic; `--src <dir>`
    produces byte-identical output to the GitHub fetch.
  - All 63 previously-mapped skills are preserved and still resolve. Verified the
    full chain end-to-end against the extracted GRF: Arrow Storm
    (`2233 → 746 → arrowstorm.str`), Storm Gust, Pneuma, Fire Wall, Meteor and Chain
    Lightning all resolve to on-disk `.str` files with valid `STRM` magic. ~179 skills
    resolve to a `STR` effect; the rest map to procedural (`2D`/`3D`/`SPR`/`CYLINDER`/
    `FUNC`) effects the client can't render (unchanged behavior). No client changes.

## 2026-07-03

### Added
- **Skill/world effect data + textures for the `.rrf` replay viewer (`/effect/…`).**
  A new, self-contained subsystem that serves Ragnarok effect assets (Fire Bolt,
  Heal, Storm Gust, auras…) as **data**, not baked images — the replay client
  renders them itself in WebGL (a port of roBrowser's `StrEffect`) and needs the
  per-layer additive blend fields intact. Four endpoints (distinct from the
  existing `/effects/…` costume bundles):
  - `GET /effect/str?file=<name>` — parses a `.str` (STRM) binary into JSON:
    `fps`, `maxKey`, and per-layer `textures` + keyframe `animations` (`frame`,
    `type`, `pos`, `uv`, `xy`, `aniframe`, `anitype`, `delay`, `angle`, `color`,
    `srcalpha`, `destalpha`, `mtpreset`). The `srcalpha`/`destalpha` D3DBLEND ints
    are kept **raw** (the client maps them to `gl.blendFunc`); `color` stays in the
    file's `0–255` range. Cross-checked byte-for-byte against the existing
    `--effects` bundle keyframes.
  - `GET /effect/texture?file=<name>` — converts a `.str` layer texture (`.bmp`
    magenta-`#FF00FF`-colorkeyed, or 32-bit `.tga` with real alpha) to an RGBA PNG
    with the transparent RGB bled outward to kill bilinear fringes. Pixel-identical
    to the vetted `extract-grf.mjs` texture pipeline.
  - `GET /effect/skill-map` and `GET /effect/table` — roBrowser's `SkillEffect` and
    `EffectTable` lookups, ported verbatim to embedded JSON by the new
    `tools/gen-effect-tables.mjs` (63 skills, 318 effect ids). Lets the client
    resolve `skillId → effectId(s) → parts` without shipping its own copy.

  `str`/`texture` parse on demand from `RESOURCE_DIR/data/texture/effect` (like
  `/image` renders from the sprite tree — no on-disk cache), with case-insensitive,
  traversal-safe path resolution for the GRF's inconsistent casing / EUC-KR names,
  and the usual immutable cache headers + `ETag`/`304` + wildcard CORS. Add
  `texture\effect` to the base `--match` to populate the source tree (see README).
  New Go package `gateway/internal/effect` (STR parser, BMP/TGA decoder, file
  store, embedded tables) with unit tests.

## 2026-07-02

### Fixed
- **Windhawk 4th-job companions now render their class-specific sprites.** The Ranger
  4th-job (Windhawk) falcon (`job=20830`, `JT_4JOB_H_FALCON`) and warg (`job=20833`,
  `JT_4JOB_WORG`) were served as the generic light monster sprites (`몬스터/매` brown
  falcon, `몬스터/워그` gray warg) because `jobname.lub` maps those ids to the plain
  monster names. The client actually draws these two from class-specific sprites in
  the `이팩트` ("effect") folder — `windhawk_hawk` (dark falcon with red ribbon
  streamers) and `windhawk_wolf` (black armored warg with green eyes) — which are
  distinct assets, not the monster ones. The resolver now hardcodes a targeted
  `nonPlayerSpriteOverride` for these two ids (both are Windhawk-only, so the remap is
  safe); they still render like any monster (own `.act`, embedded SPR palette, all 8
  directions + walk). Investigated the rest of the companion cluster too — the other
  two 4th-job companion ids `20831` (`매2`) and `20832` (`owl`) already resolve
  correctly (their `이팩트/` copies are byte-identical to the `몬스터/` sprites), and the
  lone other effect-folder creature sprite, `soul_falcon`, is a skill effect (action 0
  only, no directional frames), not a companion — so no other remap is needed.

## 2026-07-01

### Added
- **Status icons for EFSTs missing from `StateIconImgList`, starting with the stat
  food buffs.** `/icons/status/<id>.png` was previously extracted only from
  `stateiconimginfo.lub`'s `StateIconImgList` (~450 of ~1241 EFSTs). Many EFSTs the
  client *does* show an icon for are absent from that table — the client maps them to
  a `data/texture/effect/*.tga` via a convention hardcoded in its exe, not the lua
  data — so those ids `404`ed. `extract-grf.mjs` now applies a supplemental hardcoded
  `STATUS_ICON_OVERRIDES` table after `StateIconImgList` (the lua table wins whenever
  it has its own entry for an id), seeded with the 12 stat-food mappings:
  `241`–`246` (`EFST_FOOD_STR`…`LUK`) and `271`–`276` (their `_CASH` variants) →
  `str/agi/vit/dex/int/luk_gogi.tga`. Each referenced TGA is decoded to a transparent
  PNG and written to `resources/icons/status/<id>.png` exactly like the existing path,
  so `/icons/status/241.png`…`246.png` and `271.png`…`276.png` now serve the gogi
  icons. The writer reads each TGA's own header for dimensions (it never assumed a
  fixed size), so the served PNG matches the client asset regardless of shape. The
  override table is the extension point for porting the client's remaining ~129
  hardcoded EFST→effect-texture mappings.

## 2026-06-29

### Added
- **Sprite-based map effects are now baked and served.** Three more `.rsw` "type 4"
  effect ids whose asset is a *played sprite* (`.spr`/`.act`), not a `.str` —
  `EF_TORCH` (`47`), `EF_SMOKE` (`44`) and `EF_BANJJAKII` (`165`) — are now baked
  into `manifest.effects` as `{"id","pos","sprite":"<key>","delay","param"}`, and
  the procedural `EF_FIREFLY` (`45`, type `FUNC`, no asset — the client draws it
  itself) as `{"id","pos","delay","param"}`. The sprites live in the client's
  `data/sprite/이팩트/` (이팩트 = "effect") folder (`torch_01` / `굴뚝연기` /
  `크리스마스`), resolved via the `SPRITE_EFFECT_TABLE` port of roBrowser's
  `EffectTable.js`. `--effects` renders each one once into `/effects/sprites/<key>/`
  (keys `torch_01` / `smoke` / `banjjakii`): one **composited** `<i>.png` per frame
  of the effect's first `.act` action — every layer's scale, rotation, mirror and
  colour baked into a single image at its natural bounding size (a faithful JS port
  of the native renderer's per-layer affine placement + alpha/tint rasteriser), with
  `.spr` **truecolor (RGBA)** frames decoded (stored ABGR, swizzled to RGBA — the
  existing decoder is palette-only). The `sprite.json` is a
  `{"frames":[{"img","delay","offset":[x,y]}]}` play list: `delay` is the action's
  real frame interval in ms (the `.act` value ×25, default `100`), and `offset` is the
  composited image's centre relative to the effect's placement origin (RO px, +x right
  / +y down; the client negates `y`), so frames whose size shifts across the animation
  (e.g. the torch flame's growing glow) still sit on the origin. Parsing the `.act`
  required correcting the 2.x layer layout (the colour is a 4-**byte** packed value,
  not 4 floats, and attach points are 16 bytes each) and reading each layer's full
  placement. The gateway's `/effects` handler gained a
  `sprites/{key}/{sprite.json|N.png}` route. Validated on `data.grf`: `torch_01`
  (7 frames, offset `[-11,-56]`), `smoke` (1) and `banjjakii` (24 frames, real delay
  `125`) all resolving. STR/emitter/fog baking is unchanged; the EXE-bound hardcoded
  ambient ids remain skipped.
- **Parametric map emitters are now baked into `manifest.effects`.** The modern
  ambient map effects `EF_EMITTER` (`974`), `EF_ANIMATED_EMITTER` (`1073`) and
  `EF_MAGIC_FLOOR` (`1025`) are **not** `.str` files (roBrowser's `EffectTable.js`
  leaves them undefined and the client draws them from a particle spec, not an
  asset). That spec lives per-map in the client's
  `data/luafiles514/lua files/effecttool/<map>.lub` as Lua emitter tables
  (`_<map>_emitterInfo` / `_animatedEmitterInfo` / `_magicfloorInfo`, plus a generic
  `_<map>_Effect` container). During `--maps` extraction we now read that lub
  (`readEffectToolLub` — a straight-line Lua 5.1 VM reusing the iteminfo reader's
  opcode/table machinery, with a plain-text fallback for the one uncompiled lub),
  match each `.rsw` placement to its lub entry by horizontal **X/Z** position
  (≤5 units), and bake the entry's spec inline as an `emitter` field:
  `{"id","pos","delay","param","emitter":{…}}`. The emitter's `texture` is rewritten
  into the shared `_t` store (content-addressed, deduplicated like every other map
  texture); magic-floor entries carry `Speed`/`Size`/`Angle`/`RiseAngle`/`Alpha`/
  `Height0…20` instead of a texture. STR-effect baking is unchanged, and the classic
  hardcoded ambient effects (forest lights, torches, light pillars, …) remain
  skipped — the client draws those procedurally with no data we can ship. A full run
  bakes **6,740 emitter placements across 106 maps** (`974`: 6,573, `1073`: 141,
  `1025`: 26), resolving 6,713 distinct emitter textures.

## 2026-06-28

### Added
- **In-world map effects are now extracted into the pipeline.** A map's `.rsw`
  places "type 4" effect objects (`{name, pos÷5, id, delay, param[4]}`); during
  `--maps` extraction we parse them and add an `effects` array to `manifest.json` —
  one entry per placed instance, `{"id","pos","str","delay","param"}` (positions are
  **not** deduplicated; the client proximity-culls). Each `id` is resolved to its
  `.str` asset(s) via `EFFECT_STR_TABLE`, the STR-type subset of roBrowser's
  `EffectTable.js` ported into `extract-grf.mjs` (handling the `file:'bubble%d'`
  `rand:[1,4]` → `bubble1`…`bubble4` pattern); `str` is the id's deduped set of
  `/effects/<key>/` bundle keys the client picks from at random. Non-STR effect
  types (FUNC/3D/CYLINDER/SPR/weather, e.g. `45` `EF_FIREFLY`) and Korean-named
  (unservable) effects are skipped. The `--effects` step now also builds a
  `/effects/<basename>/` bundle (same `effect.json` + `tex_N.png` format as the
  costume effects) for every servable STR effect in the table, so any map's
  references resolve. `iz_dun03`, for example, gains **312 `effects`** entries (all
  `id 109` `EF_BUBBLE`), served by `/effects/bubble1`…`bubble4`.
- **Per-map fog is now folded into each map's `manifest.json`.** During `--maps`
  extraction we parse `data/fogparametertable.txt` and add a `fog` block —
  `{"near","far","color":[r,g,b],"factor"}` — to every map that has a fog row
  (omitted otherwise), the same way the shared `ui` block is added. Fog isn't in
  the `.rsw`; it lives only in this table. `near`/`far`/`factor` are the table's raw
  floats (the client multiplies `near`/`far` by 240 itself); the colour is the
  packed `0xAARRGGBB` value with the alpha byte dropped and each RGB byte ÷ 255.
  The official table puts each record's five `#`-terminated fields on separate
  lines, so the parser tokenizes on `#` across newlines. The current client yields
  **fog for ~288 maps**.
- **Every map's background music is now extracted and served at `/bgm/*`.** A new
  `extract-grf.mjs --bgm` mode reads `data/mp3nametable.txt` from the GRF (the
  client's `<map>.rsw → bgm\<file>.mp3` table) and copies the referenced `.mp3`
  tracks out of the client's loose `BGM/` folder — the audio lives next to the GRF,
  not inside it — into `resources/bgm/`, **de-duplicated by filename** since many
  maps share one track. It emits `resources/bgm/index.json` mapping each map name to
  its track. The gateway serves `/bgm/index.json` (the catalogue) and
  `/bgm/{track}.mp3` (`audio/mpeg`) with the same immutable cache/`ETag`/CORS headers
  as `/maps`. The current client yields **~183 tracks (~325 MB)** covering ~1080 maps.
- **Every world map is now extracted and served at `/maps/*`.** A new
  `extract-grf.mjs --maps` mode enumerates all `data/<name>.rsw` maps in the client
  GRF and, per map, emits the raw `.gat`/`.gnd`/`.rsw` geometry (parsed client-side)
  plus a `manifest.json`; the `.rsm` models, BMP/TGA textures (converted to
  transparent PNG with the same magenta-key + fringe-bleed as `/effects`),
  animated-water JPGs and the shared cursor/grid UI are **de-duplicated by content
  hash** into shared stores (`_m`/`_t`/`_w`/`_u`), so assets reused across maps are
  written and served exactly once. The gateway serves `/maps/index.json` (the
  catalogue), `/maps/{map}/manifest.json`, `/maps/{map}/{map}.gat|gnd|rsw` and the
  shared `/maps/_{t,m,w,u}/<hash>.*` blobs with the same immutable cache/`ETag`/CORS
  headers as `/icons` and `/effects` — replacing the per-app map bundle the
  [latamvisuais](https://github.com/adsonpleal/latamvisuais) simulator previously
  shipped, which now fetches maps remotely. A GRF-entry index makes the ~100 resource
  lookups per map O(1), keeping a full run to minutes. The current client yields
  **922 maps** (17 of the 939 `.rsw` entries are ground-mesh-less server/template
  maps and are skipped); the content-addressed stores hold 9.8k textures, 7.3k models
  and 313 water frames in **5.8 GB total** — vs. ~10–15 GB had each map's assets been
  copied per directory (water alone: 313 shared frames instead of ~30k duplicates).

## 2026-06-25

### Changed
- **Refreshed all client assets and resolver tables for the 2026-06-25 game
  update.** Re-ran `extract-grf.mjs` (`--extract`/`--icons`/`--effects`) against the
  rebuilt client GRF and regenerated the embedded id→sprite-name tables
  (`resolve/data/tables.json`) and layer-priority table (`resolve/data/layer_priority.json`)
  from the updated `luafiles514` via `gen-resolver`. The resolver tables gain **101
  new entries with none removed** — new headgears (e.g. `_pulse_of_yggdrasil`,
  `_c_giant_panda`), garments (e.g. `c_accordion_bag`) and EP18 NPC sprites now
  resolve and render — and two accessories (`1602`, `2251`) get re-tuned draw
  priorities. The extracted assets grew by ~860 sprite files and ~494
  item/collection icons each; effect-only costumes are unchanged (23 resolved).

## 2026-06-19

### Added
- **Effect-only costumes are now extracted and served at `/effects/*`.** Some
  costumes have no character sprite — auras, falling petals, spotlights, ghosts,
  weather — because the client draws them with its `.str` world-effect system, not
  as a body sprite, so the renderer can't produce them. `extract-grf.mjs --effects`
  enumerates these costumes from `iteminfo_new.lub` (exactly the ones with no
  resolvable character view), maps each to its `.str` in the GRF, and writes a
  per-effect bundle — `effect.json` (the parsed keyframe animation) plus the
  `tex_N.png` layer textures (TGA alpha kept, BMP magenta-keyed) — under
  `resources/effects/<key>/`, with a catalogue at `resources/effects/index.json`.
  The gateway serves them at `/effects/index.json`, `/effects/{key}/effect.json`
  and `/effects/{key}/tex_N.png` with the same immutable cache/`ETag`/CORS headers
  as `/icons`, for the latamvisuais map simulator to render client-side. Of the 56
  effect-only costumes in the current client, 23 resolve automatically (4 invisible
  gear-hiding costumes are excluded; the rest are Korean-named or EXE/shared-bound
  and filled in via the `STR_OVERRIDE` table). New `EFFECTS_DIR` env var
  (default `/effects`).

## 2026-06-16

### Fixed
- **Effect headgears now draw behind the character automatically, per direction.**
  Big effect accessories (auras, halos, the Sun God's Ornament `2669`) used to
  render on top of the body. RO's `TB_Layer_Priority` table gives every accessory
  a per-direction draw priority (negative = behind), so this is now derived from
  client data: the Sun God hangs behind you when you face the camera and in front
  when you face away — no per-id flagging by the caller. The `headgearBehind`
  query param is kept as a manual override for ids the table doesn't cover. The
  table is baked offline by `gen-resolver` into a new embedded
  `resolve/data/layer_priority.json` (549 accessories); `tables.json` is unchanged.

### Removed
- **The server-side render cache is gone.** Rendering is now in-process and fast,
  so the gateway renders on every request and streams the bytes directly instead
  of persisting them to a `CACHE_DIR` volume. Responses keep the same immutable
  `Cache-Control`/`ETag` headers, so the browser/CDN does the caching (and a
  revalidating client still gets a `304`, answered without re-rendering).
  Concurrent identical requests are still coalesced into a single render
  (in-process single-flight). Dropped the `CACHE_DIR` env var, the
  `gateway-cache` Docker volume, and the cache-dir setup in the Dockerfile.

### Changed
- **Rendering is now done in-process by a native Go reimplementation of
  zrenderer** (`gateway/internal/render`): SPR/ACT/PAL/IMF parsers, transform/
  compositing math, sprite assembly with attach-point parenting and z-ordering,
  palette application, and PNG/APNG output. The separate `zrenderer` Docker
  service is removed — the gateway reads the extracted GRF assets and renders
  directly, eliminating the HTTP round-trip, the shared output/secrets volumes,
  and the access-token handshake. Output is pixel-identical to the previous
  zrenderer for the validated player/monster cases.
- **`docker-compose.yml` / `docker-compose.prod.yml`**: dropped the `zrenderer`
  service and its volumes; the gateway now mounts `./resources` (read-only) and
  is configured via `RESOURCE_DIR`. Removed `ZRENDERER_URL`/`TOKEN_FILE`/
  `OUTPUT_DIR`/`ZRENDERER_TOKEN` and the `zrenderer.docker.conf` file.

### Fixed
- **`headdir`**: the head-direction enum was mislabeled (`left`/`right` swapped)
  and `headdir=straight` rendered identically to `all` (the head cycled through
  directions instead of facing front). `straight`/`left`/`right` now pin the head
  to that facing for the whole stand/sit animation while the body keeps animating
  (no frame-locking); `all` keeps the legacy looking-around cycle.
- **Garment palette variants**: ids now resolve via the client's robe tables, so
  e.g. `garment=245` renders the correct (red) "Cesta de Pitaya" basket.
- **Garment draw order per direction** (`_New_DrawOnTop`): a garment now draws in
  front of the body for back-facing directions (2–6) and behind for front-facing
  ones (0,1,7), so capes hang behind you facing the camera and over your back
  facing away. Previously every garment drew behind the body in all directions.
- **Garment sprite resolution** now picks the first folder layout where the `.act`
  and `.spr` form a matched pair (classic `로브/N/<g>/<job>`, nested
  `로브/N/N/<g>/<job>` used by newer costumes, or shared `로브/N/N`), instead of
  pairing a per-job `.act` with a shared `.spr` from a different folder (which
  rendered garbage, e.g. `garment=195` "Rabo de Rata").
- **Effect headgears behind the character** via `headgearBehind=<ids>` — lists
  the headgear ids (e.g. the Sun God's Ornament `2669`) that should render behind
  the body/head instead of in front. RO decides this in client code with no GRF
  signal, so the caller marks them.

### Added
- `gateway/cmd/gen-resolver` — an offline tool that bakes the headgear/garment/
  weapon/monster ID→sprite-name tables from the client's `luafiles514/.lub`
  bytecode into embedded JSON (decoded EUC-KR→UTF-8), so no Lua runs at request
  time. Re-run it when the client GRF is updated.

## 2026-06-15

### Changed
- The public instance is now reachable at **`https://assets.latam-tools.com.br`**
  (its own auto-provisioned Let's Encrypt certificate); documentation and the
  README gallery now point at this domain. The previous
  `https://ragassets.duckdns.org` hostname continues to work — Caddy serves both.

## 2026-06-14

### Added
- **`GET /gif`** — a sibling of `/image` that accepts every `/image` query
  parameter (same still-vs-animation rule, cache headers, and `ETag`/`304`
  support) but converts the rendered PNG/APNG to a **GIF**. An `action` yields an
  animated, infinitely-looping GIF; a `frame` (or neither) yields a still GIF.
  `outputFormat=zip` is rejected (`400`) since the response is a single image.
  Intended for clients that can't display APNG (chat embeds, link-preview
  crawlers, older tooling).

### Changed
- The gateway now does in-process **APNG→GIF conversion** (`gateway/gif.go`) —
  the only image processing it performs. It composites APNG frames onto a full
  canvas (honoring per-frame offset/blend/dispose ops) and quantizes each frame
  to its own ≤256-color palette with a reserved transparent index. GIF
  transparency is a single palette index, so antialiased sprite edges harden;
  prefer `/image` (APNG) for crisp edges.
- Added two small pure-Go dependencies used only by `/gif`: `github.com/kettek/apng`
  (APNG decode) and `github.com/ericpauley/go-quantize` (color quantization).
- All served assets (`/image`, `/gif`, `/icons/*`) now send
  `Access-Control-Allow-Origin: *`, so browsers can read the bytes via `fetch()`
  — e.g. to download a sprite or convert it client-side, not just embed it in an
  `<img>`. They're public, read-only, no-credential assets, so a wildcard origin
  is safe and needs no preflight for a simple GET.
