# Reactrade

Every move leaves an echo.

Reactrade copies any wallet's swaps from your own wallet, about a second after they happen. The trader's trade is the solid shape. Your copy is its echo: the same move, a moment later. The whole system is built from that one idea, so the brand always shows the thing it sells, which is how close your echo lands.

## The echo

The echo is the signature. Spend it in a few places and keep everything around it quiet.

- **Echo type.** A headline set in Anybody at 900 weight and width 62, with three copies behind it in `echo`. Each copy is wider than the one in front (width 72, 82, 92) and offset down and right by about 0.045em, 0.09em and 0.135em. Opacity steps down `echo-1`, `echo-2`, `echo-3`. The wider copies smear to the right, like a shape moving through time. Use it for the hero and the closing line only. Echo layers are `aria-hidden`.
- **Echo dots.** A moment in time is a disc. The trader's moment is solid `ink` (or white on violet); yours is `pollen`, trailed by three fading copies while it moves.
- **Echo offset.** In lists, your line sits under the trader's line, shifted right in proportion to your lag. A slow copy visibly lags.

Never use echoes as decoration on cards, buttons or icons. If it doesn't represent something happening later, it isn't an echo.

## Motion

Motion shows time passing, because time is the product.

- **Arrival.** On load the solid headline lands first; its echoes follow at 0.45s, 0.85s and 1.3s. That is the one load moment.
- **Scroll.** Scrolling past the hero spreads its echoes apart and fades it out as the next section arrives. The how-it-works stage is pinned: three beats crossfade as you scroll ("They swap", "Reactive hears it", "You echo it"), and the timeline dots move with your scroll. The closing headline's echoes pull together as you reach it.
- **Feedback.** Things that answer an action move: the toggle knob springs, a copy row's "You" line slides in after the trader's, cost bars draw in once.
- Ease out (`cubic-bezier(.2,.7,.2,1)`), 200–1000ms. Under `prefers-reduced-motion`, show final states and keep scroll-linked crossfades (the reader drives them).

## Colour

- **Fog** ground (`ground`, light theme) for most of the page. **Night** (`ground`, dark theme) for the app and for the limits section. **Violet** (`echo`) as a full-bleed ground for the how-it-works stage and the closing section. Grounds change between sections; that change does the work dividers would do.
- `ink` is the trader and the text. `echo` / `echo-ink` is you.
- `pollen` is the moment a copy lands, and the primary button on violet or night. It is a fill, not body text.
- `gain` and `loss` are outcomes and always come with a word (Filled, Skipped) or a sign.
- `echo-soft` is for other people's lag in comparisons, never text.

## Type

One family, **Anybody**, a variable face with weight and width axes, from Google Fonts. Width is part of the voice: headlines go narrow (62–64) and heavy (900); text stays at 100.

- Headlines are short statements that end with a full stop. Sentence case always. No all-caps labels and no small labels above headings.
- Figures use `font-variant-numeric: tabular-nums` so columns of times and amounts align.
- Lag is written with a space and a sign: `+1.3 s`.

## Shape and space

- Pills for every action and primary input, discs for moments, `radius-panel` (28px) for the few panels there are. Nothing else is rounded rectangle.
- No shadows and no hairline grids. Separate with space and ground changes.
- Generous: 144px between landing sections, 72px between columns, a 32px gutter.

## Voice

Plain, specific, a little dry. Say what happens and when.

| Do | Don't |
|---|---|
| Copied 1.3 s later. Slipped 0.2%. | Trade mirrored successfully! |
| Skipped: slippage 1.8% is above your 1% limit. | Error: limit exceeded |
| Approve 200 USDC | Grant access |
| They swap. Reactive hears it. You echo it. | Leverage cutting-edge reactive infrastructure |

"They" or "the trader" is the wallet you follow. "You" is the follower. Never "leader" in the interface, no hype words, no emoji, no exclamation marks.

## Components

- **EchoType:** the signature headline treatment.
- **Button:** pill actions. On hover a violet echo of the button slides out behind it.
- **WalletInput:** paste an address, see it checked.
- **LagChip:** a copy's lag as `+1.3 s`, coloured by speed.
- **CopyRow** and **LiveFeed:** each copy as the trader's line and your echo line, offset by lag.
- **LagCounter:** the copy loop on a time axis.
- **LagCostBars:** what each second of lag costs.
- **StatTile**, **LiveDot**, **PauseToggle**.

## References

For layout and motion ideas, not for copying:

- **60fps.design:** interaction timing for the moment a copy lands and for the toggle.
- **recent.design** and **landdding.com:** scroll-driven landing pages and hero rhythm.
- **motionin.design:** physics-based, scroll-responsive sections close to the pinned stage.
- **mobbin.com:** real trading and wallet screens for the app's feed and limits.
- **beui.dev:** animated React components (MIT core) when building the Next.js app.
- **posts.design:** launch posts and OG images for X.
