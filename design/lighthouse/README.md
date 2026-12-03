# The 3D lighthouse (home page scroll band)

The lighthouse from the logo, built headless in Blender 5.3 with the **blender-by-parts** method
(cth9191/blender-to-web, MIT): `parts.json` is the source of truth (overall size, stations, one envelope per
section), and each section is one file in `parts/` with `build(ctx)`. All envelope checks pass. The lens and
its two beams hang from one pivot and turn on the shot's `turn` curve (one moving part, one degree of freedom,
as in apekshik/anymachine); the lens flashes as a beam passes the camera.

`shot.json`: 72 frames (3 s at 24 fps), 1280x720, a fixed camera on a night shore, the beam sweeping 240°.
The frames were compiled with **oil-motion** (oil-oil/oil-motion, MIT), baked-video route:
`motion_budget.py` chose baked-video + frame-scrub (`motion-budget.json`), and `compile_scroll_video.py`
made all-keyframe MP4s (`timeline.json`). The page plays them with oil-motion's frame animator
(`src/components/vendor/oil-motion/`) in `src/components/LighthouseScrub.tsx`, mapping scroll progress
through the band to a frame. **blender-to-web**'s "film hero" route was chosen over a live three.js model:
lighter, ray-traced light, the same on every phone.

Files on the site: `public/media/lighthouse-1280.mp4` (540 KB), `lighthouse-720.mp4` (206 KB),
`lighthouse-poster.jpg` (the static frame, also the reduced-motion and no-JS view). Served with byte
ranges by `/api/video/:file`.

## Rebuild

Not committed here: the skill's template (`kit.py`, `build.py`, `tools/`), which `new_project.py`
copies. To render again:

```bash
python <blender-by-parts>/scripts/new_project.py /tmp/lh            # template
cp -r design/lighthouse/parts design/lighthouse/*.json /tmp/lh/
rm /tmp/lh/parts/05_standin.py
cd /tmp/lh && python3 build.py -- --mode shot --frames 1-72 --quality web --out renders/scrub   # needs: pip install bpy
ffmpeg -framerate 24 -i renders/scrub/f%04d.png -c:v libx264 -crf 12 -pix_fmt yuv420p source.mp4
python <oil-motion>/scripts/compile_scroll_video.py source.mp4 compiled --background-owner video \
  --budget-report motion-budget.json --frame-policy native --timeline-output timeline.json \
  --desktop-width 1280 --mobile-width 720 --desktop-crf 27 --mobile-crf 29
```

Render time on 4 CPU cores: about 20 s a frame (24 minutes for 72). If the frame count changes, update
`LIGHTHOUSE_TIMELINE` in `src/app/[locale]/page.tsx` from the new `timeline.json`.
