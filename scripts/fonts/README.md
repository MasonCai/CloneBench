# font checks

Implemented:

- `check-fonts.mjs` enforces the T6 runtime font boundary: no proprietary Apple monospace font assets or runtime references, and the bundled Source Code Pro font plus OFL-1.1 license must be present.

The check intentionally allows compliance and milestone docs to mention historical Menlo/Monaco removal while blocking runtime code and assets.
