# Third-party notices

Reference repositories under `tmp/references/` are excluded from the application. [SOURCE_REUSE_MAP.md](SOURCE_REUSE_MAP.md) records the material adapted from those references.

ReactiCX vendored components are MIT licensed, copyright 2026 rit3zh. Preserve the [included license](../mobile/src/components/reacticx/LICENSE) in distributed copies. The Stitch icons include separately sourced artwork. Confirm the icon packs' original notices and terms for the distribution inventory.

Direct catalog runtime packages are Fastify and pg under MIT, Drizzle ORM under Apache-2.0, and lru-cache under BlueOak-1.0.0. The main API and import tool use AWS SDK v3 under Apache-2.0. Local import and test tools also use Sharp and PGlite under Apache-2.0 and entities under BSD-2-Clause. Preserve the packages' license and notice material in distributions and audit the exact lockfile dependency graph ahead of release.

Wikimedia image rights are recorded per file. The importer retains source URLs, creator credit, license and modification notice. Apply each source license to its photo derivative, including share-alike where required. The local photo review receipts have the exact source evidence.

The web map uses MapLibre GL JS under BSD-3-Clause. Keep its package notices and display the tile attribution for OpenFreeMap, OpenMapTiles and OpenStreetMap contributors. [MapLibre](https://maplibre.org/maplibre-gl-js/docs/), [OpenFreeMap quick start](https://openfreemap.org/quick_start/).

## TravelPlanner

The following notice accompanies the adapted save-to-board flow.

```text
MIT License

Copyright (c) 2026 George Papadakis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Before distribution, inventory existing vendored shadcn/shadcn-space components, fonts, reference-derived assets and licenses for the actual locked dependencies. Append applicable copyright and license notices for copied code. Keep original attribution, license URLs and change information separately for each distributed place photo. Include MapLibre map data and tile-provider attribution in the map UI. The release checklist requires an inventory matched to the distributed artifacts.
