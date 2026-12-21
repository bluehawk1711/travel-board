# Third-party notices

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.


## Board cover photograph

The bundled fallback cover depicts Mehrangarh Fort, photographed by Knowledge Seeker and released into the public domain. Outscout distributes a resized WebP in `web/public/board-cover.webp` and `mobile/assets/images/board-cover.webp`. [Original Wikimedia Commons photo and license](https://commons.wikimedia.org/wiki/File:Mehrangarh_Fort.jpg)

Reference repositories under `tmp/references/` are excluded from the application. [SOURCE_REUSE_MAP.md](SOURCE_REUSE_MAP.md) records the material adapted from those references.

ReactiCX vendored components are MIT licensed, copyright 2026 rit3zh. Preserve the [included license](../mobile/src/components/reacticx/LICENSE) in distributed copies. The Stitch icons include separately sourced artwork. Confirm the icon packs' original notices and terms for the distribution inventory.

Direct catalog runtime packages are Fastify and pg under MIT, Drizzle ORM under Apache-2.0, and lru-cache under BlueOak-1.0.0. The main API and import tool use AWS SDK v3 under Apache-2.0. The main API uses the Cloudinary Node.js SDK 2.11.0 under the MIT license for image storage. Local import and test tools also use Sharp and PGlite under Apache-2.0 and entities under BSD-2-Clause. Preserve the packages' license and notice material in distributions and audit the exact lockfile dependency graph ahead of release.

Wikimedia image rights are recorded per file. The importer retains source URLs, creator credit, license and modification notice. Apply each source license to its photo derivative, including share-alike where required. The local photo review receipts have the exact source evidence.

Runtime Wikipedia GeoSearch fallback: when a catalog place has no stored photo, the Places API may return one free-licensed English Wikipedia page thumbnail from `en.wikipedia.org` / `*.wikimedia.org` using `pilicense=free`. The app displays `Wikipedia · <article title>`, links to the article and Wikipedia copyright information, and does not copy or persist the image. Wikipedia text and media remain subject to their respective licenses; attribution is shown at runtime. [MediaWiki API: Geosearch](https://www.mediawiki.org/wiki/API:Geosearch) · [Wikimedia Commons licensing](https://commons.wikimedia.org/wiki/Commons:Licensing)

The web map uses MapLibre GL JS under BSD-3-Clause. Keep its package notices and display the tile attribution for OpenFreeMap, OpenMapTiles and OpenStreetMap contributors. [MapLibre](https://maplibre.org/maplibre-gl-js/docs/), [OpenFreeMap quick start](https://openfreemap.org/quick_start/).

The spatial web canvas uses `@xyflow/react` 13.0.3 under the MIT license, copyright 2019–2025 webkid GmbH. Keep the license shipped with the library. [React Flow license](https://github.com/xyflow/xyflow/blob/main/LICENSE)

The native itinerary PDF uses `expo-print` 57.0.2 under the MIT license, copyright 2015–present 650 Industries, Inc. (aka Expo). Keep the license shipped with the Expo package. [Expo Print source and license](https://github.com/expo/expo/tree/9e5319c0f821a27b7924841903abae50e2b41790/packages/expo-print)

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


## Plus Jakarta Sans

The mobile app bundles Plus Jakarta Sans through `@expo-google-fonts/plus-jakarta-sans`. Web uses the same typeface through Next Font.

```text
Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## MapLibre React Native

Expo uses version 11.4.0 of the MIT-licensed native map bridge. Its license follows.

Copyright (c) 2022 MapLibre contributors

Copyright (c) 2015-2020 Mapbox

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Turf point-to-line-distance

Backend dependency version 7.3.4.

```text
The MIT License (MIT)

Copyright (c) 2017 TurfJS

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
