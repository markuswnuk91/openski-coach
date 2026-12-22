# Contributing to OpenSkiCoach

Thanks for helping improve video-based ski analysis. Please start by describing the problem, expected result and camera conditions in a GitHub Issue. Read [architecture and interfaces](docs/ARCHITECTURE.md) before changing an algorithm.

1. Fork the repo or work in a feature branch based on `develop`.
2. Work in the relevant module, not the frozen production `index.html` or `assets/runtime-v08.html`.
3. Run `npm test` and `npm run serve`. Open `http://localhost:8000/staging/` and verify the UI using example footage.
4. Add regression tests and describe known limitations. For tracking changes, report reference dataset, coverage, pose error, identity switches and runtime; for scores, report evidence and uncertainty. Avoid unverifiable optimal ranges or false skill rankings.
5. Open a pull request against `develop` for maintainer review. Never attach identifiable footage without consent, secrets, or datasets without redistribution rights.

**Release plan:** develop -> staged deployment -> manual verification/approved pull request to main -> production. The branch-specific automated deployment and required merge checks are planned, not enabled yet. For now the stable and staging entry points are hosted from main, with the original stable app preserved; maintainers publish staging changes deliberately.

Third-party licenses apply to their respective assets. Original software is Apache-2.0. Submit only contributions you have authority to license under Apache-2.0; document any third-party components, provenance and license requirements. Maintain the [third-party notice inventory](THIRD_PARTY_NOTICES.txt) and do not distribute identifiable footage without a lawful basis.
