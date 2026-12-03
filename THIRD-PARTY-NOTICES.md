# Third-party notices

Code and fonts in this repo that come from other projects, with their licences.

## FounderOS

Jarvis's component kit is copied from FounderOS (https://github.com/Bennettxai/FounderOS), commit `e26392c`, under the MIT licence below. Each copied or adapted file names FounderOS and this licence in a header comment. The rest of `components/g/jarvis/` is written here. The copied files:

- `components/g/*`: the G kit (41 files)
- `components/g/jarvis/useSvgCamera.ts`: the SVG camera, copied from `components/useSvgCamera.ts`
- `components/g/jarvis/galaxy-layout.ts` and `components/g/jarvis/Galaxy.tsx`: the Knowledge Visualizer's radial layout and hop walk (`lib/knowledge-views.ts`) and canvas (`components/knowledge/KnowledgeCanvas.tsx`), adapted to Jarvis's graph; each says what changed in its header
- `engine/read/skills-folder.ts`, `engine/routes/skills.ts`, `app/api/skills/[id]/route.ts` and `components/g/jarvis/SkillsCatalogue.tsx`: the read half of the skills catalogue (`lib/skills-catalog.ts`, `app/api/skills/[slug]/route.ts`, `components/skills/SkillsG.tsx`), adapted; the create and propose routes, the intake form and the seeded fallback are left behind; each says what changed in its header
- the brain observatory, from the gbrain connector: `engine/read/brain-store.ts` (adapted from `lib/connectors/gbrain.ts`, the markdown reader only), `engine/brain/brain-graph.ts` (copied from `lib/brain-graph.ts`, the page parsing and chunking only), `engine/brain/radial.ts` (adapted from `lib/gbrain-observatory.ts`, with the two demo-mode helpers of `lib/demo-mode`, `isFilming` and `demoContextHealth`, left behind), and `components/g/jarvis/brain-ring.ts` and `components/g/jarvis/BrainRadial.tsx` (adapted from `components/GBrainRadial.tsx`, the ring only); each says what changed in its header
- `components/ui/Toast.tsx`, `components/ui/use-dialog.ts`
- `lib/appearance.ts`, `lib/brand.ts`, `lib/chart-geometry.ts`, `lib/chart-sync.ts`, `lib/delta.ts`, `lib/escape-stack.ts`, `lib/format-number.ts`, `lib/g-ready.ts`, `lib/l-ready.ts`, `lib/theme.ts`, `lib/timeline-place.ts`, `lib/use-melt.ts`, `lib/use-palette.ts`, `lib/use-ui-style.ts`
- `engine/read/agent-transcripts.ts`: Usage's line parsers, incremental reader and summary, adapted from `lib/usage.ts` (the lane rules rewritten for this machine; its header says what changed)
- `engine/routes/usage.ts`: the Usage route's answer, rewritten from `lib/usage-payload.ts` without the database, the push route, auth or sample data
- `app/g-kit.css` and `app/g-kit-base.css`: the parts of FounderOS's `app/globals.css` the kit needs
- `tailwind.config.ts`, with `content` set to this repo's tree

```text
MIT License

Copyright (c) 2026 FounderOS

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

## Geist and Geist Mono

`app/fonts/Geist[wght].ttf` and `app/fonts/GeistMono[wght].ttf` are the Geist fonts (https://github.com/vercel/geist-font), taken from FounderOS commit `e26392c`, `app/fonts`.

Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at
https://openfontlicense.org.

```text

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

4) The name(s) of the Copyright Holder(s) and the Author(s) of the Font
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
