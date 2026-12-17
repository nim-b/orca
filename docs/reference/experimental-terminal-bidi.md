# Experimental terminal BiDi

Orca enables terminal BiDi by default. The prototype originated in Orca 1.4.214 and uses Unicode 13 bidirectional data.

## Desktop sidebar and tab text

Sidebar labels and tab titles use the first strong character to determine text direction. Mixed Persian or Arabic and English can appear in the same title, while sidebar icons and tab controls keep their positions. Bot item Markdown determines direction per block. These surfaces follow browser text direction independently of the terminal setting below.

## Enable / disable

To override the default before creating a terminal, use `?experimentalTerminalBidi=0`, or set the renderer's local preference:

```js
localStorage.setItem('orca.experimental.terminalBidi', '0')
```

Recreate the terminal surfaces to apply the change. Set the key to `1` or remove it to restore the default. The URL override takes precedence and accepts `0` or `1`. The preference applies to the current renderer origin. For a source reproduction:

```ts
import { ExperimentalTerminalBidiAddon } from './src/shared/terminal/bidi/terminal-bidi-addon'
terminal.open(container)
terminal.loadAddon(new ExperimentalTerminalBidiAddon())
```

Desktop panes, standalone/dashboard terminals and mobile `document/engine/terminal-init.ts` call the gated `installExperimentalTerminalBidi` after `open`, before replay/output. Native mobile and browser mobile share that document hook. Constructing the native engine's global `window.Terminal` alone does **not** activate the addon. Enable in the checkout-local WebView origin before its document starts; do not modify an installed app. Incompatible private xterm seams throw rather than silently degrade.

## Desktop terminal fonts

Persian and other Arabic-script text, including Persian digits, use a bundled face wherever it has glyphs. **Settings → Appearance → Terminal typography → Persian font family** selects it: monospaced **Vazir Code** (the default) or proportional **Vazirmatn**, **Vazirmatn Soft** or **Arad**. This applies with any selected English font. Each choice is a `unicode-range` face named `Orca <family> Arabic` in `main.css`.

**English font family** in the same group controls Latin text and ASCII digits. Existing font choices carry over to this setting. The four bundled families are also offered there; the proportional ones support variable font weights.

The bundled faces are from [Vazir Code v1.1.2](https://github.com/rastikerdar/vazir-code-font/releases/tag/v1.1.2), [Vazirmatn v33.003](https://github.com/rastikerdar/vazirmatn/releases/tag/v33.003), [Vazirmatn Soft v1.1.2](https://github.com/truthofmatthew/vazirmatn-soft/releases/tag/v1.1.2) and [Arad 2.5.1](https://github.com/MohamadDarvishi/Arad/releases/tag/2.5.1) (the for-terminal variable build). Their license files are in `resources/licenses/`.

The interface has its own choice: **Settings → Appearance → Persian font** puts the same `Orca <family> Arabic` face ahead of the IDE font, in the main window, pop-outs and chat. **System default** (the default) adds none.

## Original failing case

Compare experiment-off and experiment-on recreated sessions:

```sh
printf 'سلام دنیا\n'
printf '\033[31mسلا\033[32mم\033[0m دنیا\n'
printf 'می\u200cروم 123 (abc) فارسی\n'
printf '\u2067سلام abc 123\u2069\n'
```

The original DOM renderer displays logical cell order; the original WebGL joiner loses Arabic context at ANSI changes or when the cursor enters a joined run. In `zsh -f`, type `سلام دنیا`, then Left, insert `X`, Backspace, Delete, Home, End. Bind those ANSI keys if the clean shell has no bindings. Shell redraw padding spaces are not altered input; execute a quoted argument/`printf` when checking bytes delivered to the shell.

At eight columns, print `سلام abc 123 xyz`: its Latin-only continuation must retain the first row's paragraph context. Resize wider/narrower; compare logical copy/buffer text as well as appearance.

## Design and invariants

- **Logical order stays authoritative.** Original PTY/input/paste bytes, buffer order, markers, search, OSC 8 data, replay, serialization, logical selection/copy and terminal dimensions are unchanged. SGR cell/pixel mouse protocols remain physical; only text hit-testing maps into logical cells.
- **Paragraph first, rows second.** `terminal-bidi-layout.ts` follows `isWrapped` through the entire paragraph, including off-viewport rows. `bidi-js` resolves embeddings/isolates, weak/neutral text and brackets once for that paragraph. L1 trailing reset and L2 run reordering use existing physical-row boundaries. No cells move between rows.
- **Application-wrapped paragraphs.** TUIs hard-wrap prose into separate terminal lines. `terminal-bidi-block-direction.ts` gives a continuation row the direction of the first row, even when it starts with a Latin word. Adjacent prose rows must have the same gutter width, including indentation and any transcript bar with its following spaces. A new list marker starts a separate paragraph. Otherwise the first word must be too long to fit on the preceding row.
- **Base direction of mixed prose.** In the normal output buffer a paragraph is right-to-left when its first strong character is RTL or it holds more RTL than Latin letters, so `ERP تأیید شما را ثبت کرد.` reads right-to-left with `ERP` at the right edge. Mostly Latin rows such as `git commit -m "پیام"` stay left-to-right. An English rendering after `/` at the end of an RTL paragraph is not counted and is kept as one left-to-right unit, so its final full stop stays with it; continuation rows that hold no RTL text are drawn as written.
- **Tables.** A row with two or more box-drawing verticals (`│ ┃ ║`) is a table row (`terminal-bidi-table.ts`). Borders are separate on-grid runs and column order never changes; each cell is resolved as an isolated paragraph, and a multi-line cell takes the direction of its first line. A left-aligned RTL cell mirrors its padding so the text starts at the cell's right edge; right-aligned and centred cells stay in place. A box with a single cell, such as an agent's question panel, frames prose: it follows the mixed-prose rule above instead of the first strong character, and its continuation rows follow suit.
- **Panes.** `terminal-bidi-panes.ts` resolves each pane within its own columns. A background change at the same column on four consecutive rows can mark a split, as in Claude Code's diff panel. Vertical strokes, ASCII pipes and isolated Unicode block elements can mark a divider when they line up across rows, even when the glyph changes. Padding alone also qualifies vertical box strokes, thin side bars and isolated blocks at the right edge. Horizontal runs of blocks stay together as text. Matching dividers above and below can bridge a blank in the divider. Within each background region, two or more table borders keep their cells on the table grid. Trailing blanks fill the gap in front of an anchored body.
- **Right-aligned prose.** RTL paragraphs in the normal output buffer are anchored to the rightmost grid column. Printed indentation and transcript prefixes such as `│ ABC ` stay on the left, with the Persian body resolved independently. Alternate screens, normal-buffer rows written by absolute cursor addressing, and shell prompt rows retain their existing placement. The visual gap holds the original trailing blank cells, so hit-testing and selection still identify logical columns.
- **Native contextual shaping.** Resolved directional runs retain logical text and inline style spans; they are not isolated cell glyphs. A resolved `bidi-override` prevents a second paragraph-order decision while browser shaping/mirroring retains Arabic/Persian context across color, cursor and selection changes. ZWNJ/ZWJ, marks, surrogates and wide continuations retain their cell ownership.
- **Grid extents, measured internal advances.** Native `Range` geometry is scaled to the run's original terminal-column extent. Internal advances can be fractional/nonuniform; adjacent run extents remain on-grid. Zero-width native ligature ranges share their measured interval proportionally to logical cell widths, yielding distinct insertion stops without splitting drawing. This is not OpenType ligature-caret extraction.
- **One geometry source.** `terminalBidiGeometry(terminal)` exposes `visualToLogical(absRow, fractionalVisualColumn, boundary?)`, `logicalToVisual(absRow, logicalColumn, 'start'|'end')` and `cellBoxes(absRow)`. Rows are buffer-absolute, columns zero-based. Directional affinity and final/exact endpoints are explicit. Xterm selection/linkifier, app HTTP/file fallback, IME/textarea/preedit, mobile touch/link/selection and handle placement consume it.
- **Synchronized output.** A selection redraw during DEC mode 2026 must keep the last complete frame visible. The terminal refreshes when the application ends the synchronized update.
- **Logical selection semantics.** Xterm's contiguous half-open logical selection is preserved; its visual projection can be disjoint. Mobile retains inclusive logical endpoints before converting to xterm. A visual swipe is not a separate visual-copy model.
- **Renderer/lifecycle integration.** The layer is inside `.xterm-screen` so retained replay frames capture it. DOM and WebGL/fallback share it; only participating paragraph rows are masked underneath. Replacement rows paint logical ANSI/background/trailing blank-cell backgrounds, selection, cursor, links and decoration colors; search/decoration borders project into intervals. Legacy Arabic joining is bypassed only for enabled terminals; Indic behavior remains. Actual renderer/selection paints are hooked, including redraw-only frames and renderer replacement. DEC 2026 holds the old frame until an authoritative xterm paint. Disposal restores methods/masks.
- **Cursor ownership.** On projected rows the overlay draws the cursor at its visual column. The native cursor is hidden during xterm’s draw so its block background cannot leave a line at the logical column.
- **Scroll and resize.** Scrolling reuses measured rows that remain in the viewport. After a resize or reflow, the overlay attaches the new rows together and measures their glyph bounds before applying horizontal scaling.
- **WebGL glyph draw-list suppression.** Row masks alone cannot prevent native glyph bearings/descenders from escaping the projected row. For the pinned xterm/WebGL versions below, `terminal-bidi-core-hooks.ts` wraps the private `_glyphRenderer.value.render(model)` seam, validates `model.lineLengths` as `Uint32Array`, temporarily sets participating viewport-row lengths to zero, and restores them in `finally`. Native glyphs are therefore omitted before draw-list construction, without mutating buffer cells or atlas state; the shaped overlay and background/selection masks remain. Hooks are refreshed for replacement renderers/glyph renderers and restored on disposal. Incompatible private shapes fail explicitly. This is a pinned implementation contract, not a public xterm API or broader compatibility claim.
- **Leading zero-width fix.** An experiment-gated `InputHandler.experimentalBidi` change in the xterm fork retains leading zero-width prefixes at the current column without advancing, then prepends them to the next logical cell. Existing parser semantics remain unchanged when disabled. This is not an output sanitizer.

## Dependencies / regeneration

- **Desktop and mobile xterm / WebGL.** `6.1.0-beta.340` / `0.20.0-beta.333`, from upstream `196f7bca6f8c60137c8ee7dbfdbb7859c5b2fe7b`.
- **UBA.** `bidi-js@1.1.0` uses Unicode 13 data from `f7826ac23bf365552bf2ac3dd51296e5f3e72970`.
- **Cell widths.** Orca’s existing Unicode 11 provider remains authoritative.
- **Licensing.** The MIT notice is in `resources/licenses/bidi-js/LICENSE-MIT` and is also embedded in the generated mobile document, where legal comments are stripped.
- **Dependency review.** The single declared dependency is `require-from-string@2.0.2`. The browser distribution is self-contained. Review Unicode conformance and maintenance before promotion.

### Xterm fork

Xterm core development happens in the fork [`nim-b/xterm.js`](https://github.com/nim-b/xterm.js), not in pnpm patches. Its branch `orca/<xterm version>` starts at the upstream commit pinned in `config/patches/xterm-upstream.json`. The first commit is Orca's core source patch, verbatim; fork-only changes such as the leading zero-width fix follow as separate small commits. The local clone is `~/orca/xterm.js`.

Root and mobile `package.json` both point `@xterm/xterm` at the same release tarball and both lockfiles pin its integrity. The tarball keeps the upstream package name and version, so addon peer ranges still resolve. The addon imports xterm only as types, avoiding a second runtime engine. Mobile document build and Metro resolve the shared source’s `bidi-js` from mobile’s dependencies.

The core patch and source patch in `config/patches/` are a frozen legacy snapshot, unregistered in both workspaces. Do not edit, regenerate or re-register them. Headless and addon packages carry no BiDi code and keep upstream Orca's pnpm patches; mobile keeps its own WebGL patch in `mobile/patches/`.

To change xterm, commit to the fork branch, then build and release from a clean clone:

```sh
cd ~/orca/xterm.js
version=6.1.0-beta.340
build=2 # next unused number for this version
out=$(mktemp -d)
git switch "orca/$version" && test -z "$(git status --porcelain)" || exit 1
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PUPPETEER_SKIP_DOWNLOAD=1 npm ci
# Same stamps upstream's publish step applies; never commit them.
sed -i '' "s/XTERM_VERSION = '[^']*'/XTERM_VERSION = '$version'/" src/common/Version.ts
npm pkg set version="$version" commit="$(git rev-parse HEAD)"
rm -rf lib out out-esbuild && npm run package
npm pack --ignore-scripts --pack-destination "$out"
git checkout -- package.json src/common/Version.ts

export GH_TOKEN=$(gh auth token --user nim-b)
git tag "orca-$version-$build"
git -c credential.helper= -c credential.helper='!gh auth git-credential' \
  push origin "orca/$version" "orca-$version-$build"
gh release create "orca-$version-$build" "$out/xterm-xterm-$version.tgz" \
  --repo nim-b/xterm.js --verify-tag --latest=false \
  --title "@xterm/xterm $version for Orca (build $build)" --notes "Built from $(git rev-parse HEAD)."
```

Then set the new tarball URL in root and mobile `package.json`, run `pnpm install` in both, and rebuild the ignored mobile artifacts:

```sh
cd mobile
node scripts/build-terminal-webview-engine.mjs
node scripts/build-terminal-document-script.mjs
```

When an Orca release bumps the xterm pins or changes its core source patch, create `orca/<new version>` from the new pinned commit, apply the release's source patch as the first commit and cherry-pick the fork-only commits. Use the pinned toolchain; a dev `npm run setup` pass de-minifies `lib/*.mjs`. Do not hand-edit minified bundles.

## Unsupported / unverified

- **Unsupported:** inline images overlapping reordered rows. Image tile/placeholder positions remain the existing physical grid; LTR image rows keep their old path. Arbitrary custom decoration/widget content is not made BiDi-aware.
- **Unverified:** native iOS/Android font engines, touch-handle dragging, hardware/soft-keyboard IME, assistive-technology navigation, remote desktop combinations and a full interactive-TUI matrix. Browser mobile proof is not a device test.
- **Experimental trade-off:** nonuniform internal run advances and native font shaping vary by font/platform; only run/grid extents are guaranteed by design. Ligature insertion partitions are deterministic, not font-authored.
- **Unicode scope:** Unicode 13 UBA plus Unicode 11 widths is not current-Unicode conformance. Review data/conformance updates before any release claim.
