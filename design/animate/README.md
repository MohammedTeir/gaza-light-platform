# Animations (cth9191/animate)

`pieces/order/` is the 40-second "The order we are following" video on the verification page
(`public/media/order-of-steps.mp4`, served with byte ranges by `/api/video/:file`). It is drawn in
code in the brand style `styles/gazalight/` and scored in code; its review results are in `LOG.md`.

**Re-render it whenever a legal step changes** (the EIN letter, the bank account, Form 1023): edit the
`STEPS` list and the lit windows in `src/scenes.js`, update the date in the header, then, with the
animate skill installed (`SKILL` = its `plugins/animate/skills/animate` folder):

```bash
node $SKILL/tools/build.mjs design/animate/pieces/order
node $SKILL/tools/export.mjs design/animate/pieces/order --share
node $SKILL/tools/review.mjs design/animate/pieces/order
cp design/animate/pieces/order/renders/share.mp4 public/media/order-of-steps.mp4
```

Also update the transcript (`verification.videoLines` in `src/i18n/dictionaries/en.ts`). Renders,
frames and review sheets are not committed.
