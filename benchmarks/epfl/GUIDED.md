# Experimental guided skier tracking: evaluation (2026-12-23)

**Decision: do not promote.** Pause the experimental option in the staging UI. The regular automatic subject crop and stable v0.9.0 are unchanged. This test reproduces the reported premature crop shrink/loss. A hybrid that preserves the full-body envelope is promising on one front-facing sequence but still fails to acquire or retain the skier on difficult sequences.

## Paired EPFL Ski2DPose comparison

Five official validation sequences, 123 annotated frames, 1,390 visible labeled points. Manual click on the visible torso in the first decoded frame (before reading the labels for scoring), identical sampling timeline per sequence (regular 8 Hz and additional exact annotation times, so not a phone-speed benchmark). Use the pinned PoseNet worker under Node WASM as in the main benchmark. No evaluation coordinates are used as model input. See [EPFL data permissions and baseline method](README.md). No source data or overlays are included.

| Approach | PCK@10% (all visible points) | Approx. target matches | Annotated frames with all visible landmarks inside crop |
| --- | ---: | ---: | ---: |
| Automatic | 315/1390 (22.7%) | 51/123 | 45/123 |
| Guided V1 (deployed experiment) | 15/1390 (1.1%) | 3/123 | 0/123 |
| Guided V2 (torso features, expansion, no shrink on incomplete pose) | 71/1390 (5.1%) | 9/123 | 10/123 |
| Guided V3 (V2 plus independent recent-pose search and bounded full-frame fallback) | 207/1390 (14.9%) | 31/123 | 33/123 |

PCK counts absent/low-confidence predictions as misses. Crop containment is conditional on a crop being present, with missing crops counted as misses. Automatic uses its reported inference crop when available, otherwise next pose-based preview; guided uses its reported preview, so crop-containment columns are diagnostic and not identical inference policies. Identity match is only a torso-proximity proxy, not a fully labeled identity-switch metric. A low model-call count after early loss is not a performance improvement.

| Sequence (video/split) | Annotations | Auto PCK | V1 | V2 | V3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5UHRvqx1iuQ/0 | 63 | 15.0% | 0% | 0% | 0% |
| 5UHRvqx1iuQ/1 | 32 | 52.1% | 4.3% | 18.9% | 57.6% |
| qxfgw1Kd98A/1 | 10 | 0% | 0% | 4.7% | 5.7% |
| uLW74013Wp0/0 | 9 | 0% | 0% | 0% | 0% |
| zW1bF2PsB0M/0 | 9 | 21.9% | 0% | 0% | 0% |

V3 completed the front split, including all visible landmarks in the preview for 31/32 labeled frames (V1 0/32; V2 8/32), but needed 214 vs 158 automatic model calls. All other guided V3 runs stopped early. Even on that front clip, matched-target conditional left-knee error increased (19.1° over 10 jointly measurable frames to 27.4° over 15); left hip 19.0°/14 to 28.1°/20. These results do not validate ski scores, physical angles, or general superiority. Grouped results include difficult start gates, course crew and foggy/small skiers. The improved variants were developed on these test clips, so any future promotion should use new untouched sequences and real phone videos.

## Reproduce

Use the dependency and private archive download instructions in README.md, extract the five videos into the private data directory with names VIDEO-SPLIT.mp4. The archived V1/V2/V3 modules are benchmark-only, not imported by the public app. From repo root (DATA and NODE_PATH as in README.md):

```sh
for mode in auto v1 v2 v3; do
  while read vid split x y; do
    unzip -p "$DATA/videos.zip" "Videos/$vid/$split.mp4" > "$DATA/$vid-$split.mp4"
    NODE_PATH="$DATA/node_modules" node benchmarks/epfl/guided-bench.mjs "$PWD" "$DATA" "$vid" "$split" "$mode" "$x" "$y" > "$DATA/$vid-$split-$mode.json"
  done <<'SEEDS'
5UHRvqx1iuQ 1 .459 .37
qxfgw1Kd98A 1 .495 .445
uLW74013Wp0 0 .686 .418
5UHRvqx1iuQ 0 .70 .49
zW1bF2PsB0M 0 .36 .575
SEEDS
done
```

See guided-result.json for all per-clip results. Next step: better initial identity acquisition/person detection, then independent held-out comparison of same-skier coverage, full-body crops, all-visible-point accuracy, conditional angle errors and device time. Preserve the automatic mode when the indicated skier cannot be confirmed.
