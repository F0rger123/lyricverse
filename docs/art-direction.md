# Lyricverse art direction (read before touching any style)

The owner's verdict on v0.1: "a lot of the art styles don't look good." Diagnosis from full-size screenshots:

1. **Everything looks the same.** Album-color mode washed every style into the same muddy lavender/purple gradient. The bold flat color pairs from the approved mockup (lime on purple, cobalt and lime, orange, black and magenta) disappeared.
2. **Confetti dots everywhere.** Random colored particles over every style read as cheap and generic.
3. **Generic glow soup.** Blurred blobs, soft gradients and glows behind everything = the "AI generated" look.
4. **Template clutter.** Page counters ("06 / 24"), tiny tracked-out labels, badges, round stickers, metadata strips. They add nothing.
5. **Timid type.** Lyrics small, centered, plain, with flat fades. Not kinetic.

## What good looks like

The reference is the Instagram reel the owner loves (kinetic lyric videos): one word or short phrase at a time, **huge** (fills 60 to 90 percent of the width), set in a strong display face, on a **flat, bold, saturated** color field, cut hard to the beat. Plus a printed book page with the sung line highlighted. Poster energy, music-video editing, Swiss/brutalist confidence. Think: lyric videos by real motion designers, album art, gig posters, magazine covers, title sequences.

## Rules for every style

- **Type is the hero.** The current word or line is the largest, clearest thing on screen, readable from across a room. Minimum cap height for the active word about 12 percent of screen height in word-at-a-time styles.
- **Real motion design.** Per-letter or per-word animation with designed easing (overshoot, snap, mask reveals, slides, scale punches, rotation, skew), timed to word starts, with a hit on the beat. No plain opacity fades as the main motion. Motion must differ between styles.
- **Committed color.** Each style has a strong color system of 2 to 3 flat colors. Large flat fields, not gradients-for-decoration. In album mode, use the new `palette()` result (vivid, saturated, contrast-safe) mapped into the style's own structure. Never let the whole screen turn into a muddy mid-tone.
- **One idea per style, executed fully.** If a style is a "receipt", it should look like a real photographed receipt with real paper and print texture, not a white box. If it is a "tunnel", the viewer should feel motion and depth.
- **No clutter.** No page counters, no line counters, no badges, no stickers, no metadata strips, no tiny tracked-out labels. At most one small, well-set credit (song title and artist) where it fits the concept, or none.
- **No random particles or glow blobs** unless the style's concept is built on them (e.g. sparks in a fire style). Stage-level particles default off.
- **Depth and texture where it serves the concept:** paper grain, ink spread, halftone, film grain, chromatic aberration, light, shadow, perspective. Use real techniques (canvas, SVG filters, CSS 3D), not just blur.
- **Beat-only (no lyrics) scenes** must look like finished art: strong composition, the song title set beautifully, visuals driven by the music.
- **Works at every size**: full screen 2560x1440 and a 300 px phone thumbnail.
- **Readable**: active text contrast 4.5:1 or better.

## Process (mandatory)

For every style you own: screenshot it full size (1280x720) at at least 3 moments (`?style=<id>&t=<s>`), with at least 2 different album palettes plus its own style colors, and with no-lyrics mode. Grade it honestly 1 to 10 against: would a professional motion designer put this in a lyric video? Anything under 8 gets reworked or replaced with a stronger concept. Keep iterating until every style is an 8+.
