# OpenSkiCoach

**Train smarter. Ski better.**

**[🚀 Try OpenSkiCoach](https://markuswnuk91.github.io/openski-coach/) · [🧪 Try Staging](https://markuswnuk91.github.io/openski-coach/staging/)**

A browser-based, experimental ski-video analysis and coaching project. Select a ski clip (up to two minutes) or try a bundled example. The clip is processed on your own device, not uploaded to an analysis server. GitHub serves the website and may process ordinary technical access data.

- **Stable demo:** [OpenSkiCoach](https://markuswnuk91.github.io/openski-coach/) — the proven v08 standalone release.
- **Staging:** [OpenSkiCoach Staging](https://markuswnuk91.github.io/openski-coach/staging/) — experimental development UI, running the modular source code directly. It shares the public Pages site but is clearly labelled and separate from the stable entry point. Do not rely on experimental results for safety decisions.

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [architecture and contracts](docs/ARCHITECTURE.md).

```text
src/
  tracking/      pose engine and worker, subject/ROI tracking, temporal bridging
  biomechanics/ joint angles, image-plane ski geometry, turn metrics
  scoring/       rhythm and symmetry, technique and movement indicators
  coaching/      feedback and drill recommendations
  web/           dashboard integration and asset bootstrap
staging/         browser entry point for modular development
tests/           deterministic existing regression tests
assets/          frozen v08 asset seed with third-party vendor code/model/media
index.html       stable, standalone v08 release (do not hand-edit to develop)
```

Local development (Node.js 22+ and Python 3; no npm dependencies required):

```sh
npm test
npm run serve
```

Open `http://localhost:8000/staging/`. Source edits are reflected after refresh; use a local HTTP server, not a file:// URL. The stable website remains a single file for now. Staging loads its pinned assets and independent ES modules over HTTP and keeps video decoding and analysis entirely in the browser.

## Deployment

The public GitHub Pages site serves `main` from its root. Stable `index.html` and `staging/index.html` are separate entry points. The initial modular staging release is published from main while stable remains unchanged. The `develop` branch is the development baseline for future feature branches. Automated branch-specific staging deployment, required CI/reviews and promotion are the next step; they are not yet enforced.

## Measurement limitations

The current technique scores are exploratory 2D indicators, not a validated assessment of general ski skill. The app deliberately withholds estimates when insufficient reliable data are available. True edging angle, ground forces, slope-relative geometry and pressure percentages require additional evidence. The demo pose fixture is model-generated, not human-labelled ground truth. Future benchmark datasets should quantify tracking coverage, accuracy, identity switches and agreement with instructor annotations.

## Licensing & privacy

Third-party assets retain their respective licenses; see [CREDITS.txt](CREDITS.txt) and [APACHE-2.0.txt](APACHE-2.0.txt). The project-level open-source license for original code is pending maintainer selection; no redistribution permission beyond the applicable third-party licenses and GitHub terms is implied. Do not commit private ski videos, access tokens, or unlicensed datasets. Before broad public use, the maintainer should verify applicable legal notice and privacy obligations.

