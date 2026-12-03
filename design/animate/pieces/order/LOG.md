# LOG — "The order we are following"

## Run 1 (2026-12-03)
- Intake: brand look (new style `gazalight`, made from the owner's logo and icons), 16:9 for the website, music + on-screen text.
- Story check: F2 chronology on one fixed stage, 9 beats, approved as proposed.
- Look check: 4 frames (7.2, 16.8, 29.4, 38.5 s) approved. Fixes before showing: core `trace()` rounds corners, so the style draws straight segments (`glTrace`); window 1 moved off the door; leaves redrawn as ellipses; the pending EIN window dimmer than the lit ones, with no glow.
- Storyboard: 9 panels approved.
- Facts: from the owner's primary documents (Articles of Incorporation filed Nov 19, 2026; vetting packet Nov 29, 2026). The skill's web check was not run, on purpose: it would send the organization's details to a search engine, and the primary documents are the better source. Status is dated "December 2026"; re-render when a step changes (the EIN letter, the bank account, Form 1023).

## Review (tools/review.mjs)
| check | result |
|---|---|
| text (cut off / overlap / safe zone) | PASS |
| hard cuts | PASS (0) |
| stage holds | PASS (100% of frames) |
| silence before the payoff | PASS (1.7 s at <= -40 dBFS) |
| loudest window in the payoff act | PASS (31.0 s, -8.9 dBFS) |
| story arc: payoff is the loudest act | PASS after the fix (return pad 0.032 -> 0.018, plucks 0.35 -> 0.22) |
| dead beats | PASS |
| loudness | -14.7 LUFS integrated, true peak -1.0 dBFS |
| F2 morph bridges (>= 4) | FAIL by design: a locked-off build on one stage has no shape morphs |
| F2 counter present (>= 80%) | FAIL: the "n / 6" counter is hidden during the payoff and the return (about 77% of frames); the check also expects dark ink on a light sheet, so no box was declared |

Weakest shot: the turn (27-31 s). The dashed beam is thin at 1080p and could read as decoration; a slightly wider dash would make "the plan, not yet lit" clearer.
Not verified: how the score sounds (measured only).
