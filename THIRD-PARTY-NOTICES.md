# Third-party notices

Parasol Writer is MIT-licensed (see [LICENSE](LICENSE)). It bundles the work of others listed here: the npm packages whose code is in the app, its fonts, its spelling dictionaries, and its pictures and sounds. Each keeps its own license.

## Parasol UI

The interface is built on Parasol UI, by Thomas Frank, under the MIT License. A copy of its packages is in `parasol/`. Some of its color themes start from other people's palettes (Synthwave '84, Everforest, Catppuccin, Nord, Gruvbox, Rosé Pine, Tokyo Night, Vesper); their credits and licenses are in [`parasol/tokens/tokens/themes/CREDITS.md`](parasol/tokens/tokens/themes/CREDITS.md).

## Syntax themes

Settings › Appearance › Syntax theme offers code colors taken from these palettes, each under the MIT License. Only color values are used, no code: GitHub's Primer (GitHub Inc.), One Light and One Dark (Atom, GitHub Inc.), Dracula and Alucard (Dracula Theme), Solarized (Ethan Schoonover), Catppuccin (Catppuccin), Gruvbox (Pavel Pertsev), Tokyo Night (enkia) and Rosé Pine (Rosé Pine). They are listed in `src/lib/code/syntax-themes.palette.ts`.

## Fonts

Geist, IM Fell English and Nebula Sans are under the [SIL Open Font License 1.1](https://openfontlicense.org). Each font's folder keeps its full license (`OFL.txt`).

- **Geist**: Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font). In `parasol/ui/assets/fonts/geist/`.
- **IM Fell English**: Copyright (c) 2010, Igino Marini (mail@iginomarini.com). In `src/assets/fonts/im-fell-english/`.
- **Nebula Sans**: Copyright (c) 2024, Nebula Entertainment & Broadcasting LLC (https://nebula.tv), with Reserved Font Name 'Nebula'. Based on Source Sans, copyright 2010-2024 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'. In `src/assets/fonts/nebula-sans/`.

## CRT Mode

CRT Mode's display code (`src/lib/crt/phosphoric/`) is a copy of [Phosphoric](https://github.com/TomFrankly/phosphoric)'s, by Thomas Frank, under the MIT License. Phosphoric was inspired by [cool-retro-term](https://github.com/swordfish90/cool-retro-term) and uses none of its code.

Its fonts:

| Font | Where | License |
| --- | --- | --- |
| [3270](https://github.com/rbanffy/3270font) by Ricardo Banffy and others | `src/lib/crt/phosphoric/fonts/3270.woff2`, a subset | BSD 3-Clause, in `3270-LICENSE.txt` beside it |
| Glass TTY VT220 by [Viacheslav Slavinsky](https://github.com/svofski/glasstty) | `src/lib/crt/phosphoric/fonts/vt220.woff2`, a subset | Public domain, in `vt220-LICENSE.txt` beside it |
| PxPlus IBM VGA 8x16 and PxPlus IBM MDA by VileR, from [The Ultimate Oldschool PC Font Pack](https://int10h.org/oldschool-pc-fonts/) | `src/lib/crt/phosphoric/fonts/ibm-vga.woff2` and `ibm-mda.woff2`, subsets | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), in `ibm-pc-LICENSE.txt` beside them |
| [VT323](https://github.com/phoikoi/VT323) by Peter Hull | from `@fontsource/vt323` | SIL Open Font License 1.1 |
| [Departure Mono](https://departuremono.com) by Helena Zhang | from `@fontsource/departure-mono` | SIL Open Font License 1.1 |
| [IBM Plex Mono](https://github.com/IBM/plex) and [IBM Plex Sans Condensed](https://github.com/IBM/plex) by IBM | from `@fontsource/ibm-plex-mono` and `@fontsource/ibm-plex-sans-condensed` | SIL Open Font License 1.1 |
| [Orbitron](https://github.com/theleagueof/orbitron) by Matt McInerney | from `@fontsource/orbitron` | SIL Open Font License 1.1 |

The two IBM PC fonts stay under CC BY-SA 4.0 here, not Writer's MIT license.

Its sounds, in `src/lib/crt/phosphoric/sounds/`, are cut or mixed from these recordings, filtered and leveled. All are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| File | Recordings |
| --- | --- |
| `buckling.wav` | [Typewriter typing test (typewriter turned off)](https://freesound.org/people/zrrion/sounds/586853/) by zrrion |
| `blue.wav` | [Typing on a keyboard](https://freesound.org/people/SamsterBirdies/sounds/489424/) by SamsterBirdies |
| `brown.wav` | [Keyboard - Press down](https://freesound.org/people/Foxfire-/sounds/570754/) and [Keyboard - Key release](https://freesound.org/people/Foxfire-/sounds/570755/) by Foxfire- |
| `case.wav` | By Joseph Sardin on [BigSoundBank](https://bigsoundbank.com): [Industrial switch 1](https://bigsoundbank.com/industrial-switch-1-s3061.html) and [2](https://bigsoundbank.com/industrial-switch-2-s3062.html), [Switch on a power strip](https://bigsoundbank.com/switch-on-a-power-strip-s0027.html), [Thermostat 1](https://bigsoundbank.com/thermostat-1-s2191.html), [Cathode screen off 3](https://bigsoundbank.com/cathode-screen-off-3-s1785.html), [Vinyl disc end](https://bigsoundbank.com/vinyl-disc-end-s0588.html), [Cassette player: play and pause](https://bigsoundbank.com/cassette-player-play-and-pause-s0570.html) and [play](https://bigsoundbank.com/cassette-player-play-s0565.html) |

## English dictionaries (SCOWL)

The dictionaries in `public/dictionaries/` (American, British, Canadian and Australian English, "large" size) are the Hunspell dictionaries made from [SCOWL](http://wordlist.aspell.net/), version 2020.12.07, by Kevin Atkinson and others. Their terms allow use, copying, changing and distribution, with the copyright notices kept. Each dictionary's folder keeps its full README with every copyright and license notice that applies (`README_<id>-large.txt`).

## Paper Mode paintings

The paintings Paper Mode offers as backgrounds (in `parasol/ui/assets/paper/`) are 19th-century works in the public domain: by George Inness, Louis Douzette, Frank Short (after J. M. W. Turner), Jean-François Millet and others. No license applies.

## Writing timer sounds

The writing timer's sounds (in `public/sounds/`) are made from two public domain recordings from pdsounds.org, by way of Wikimedia Commons: a ticking clock and a gong (CC0). [`public/sounds/CREDITS.md`](public/sounds/CREDITS.md) has their sources.

<!-- npm packages: written by `npm run notices` -->

## npm packages

These packages are bundled into the app. Each is listed with its license and its copyright notice; the full text of each license follows.

| Package | Version | License | Copyright |
| --- | --- | --- | --- |
| [@capacitor/core](https://capacitorjs.com) | 9.2.0 | MIT | Copyright (c) 2017-present Drifty Co. |
| [@codemirror/autocomplete](https://code.haverbeke.berlin/codemirror/autocomplete) | 6.20.4 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/commands](https://code.haverbeke.berlin/codemirror/commands) | 6.11.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-cpp](https://github.com/codemirror/lang-cpp) | 6.0.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-css](https://github.com/codemirror/lang-css) | 6.3.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-go](https://github.com/codemirror/lang-go) | 6.0.1 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-html](https://code.haverbeke.berlin/codemirror/lang-html) | 6.4.12 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-java](https://code.haverbeke.berlin/codemirror/lang-java) | 6.0.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-javascript](https://github.com/codemirror/lang-javascript) | 6.2.5 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-json](https://github.com/codemirror/lang-json) | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-markdown](https://code.haverbeke.berlin/codemirror/lang-markdown) | 6.5.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-php](https://github.com/codemirror/lang-php) | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-python](https://github.com/codemirror/lang-python) | 6.2.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-rust](https://github.com/codemirror/lang-rust) | 6.0.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-sql](https://github.com/codemirror/lang-sql) | 6.10.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-xml](https://github.com/codemirror/lang-xml) | 6.1.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/lang-yaml](https://code.haverbeke.berlin/codemirror/lang-yaml) | 6.1.4 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/language](https://code.haverbeke.berlin/codemirror/language) | 6.13.1 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/legacy-modes](https://code.haverbeke.berlin/codemirror/legacy-modes) | 6.5.5 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/search](https://code.haverbeke.berlin/codemirror/search) | 6.7.3 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/state](https://code.haverbeke.berlin/codemirror/state) | 6.7.6 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/streamparser](https://code.haverbeke.berlin/codemirror/streamparser) | 6.0.0 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@codemirror/view](https://code.haverbeke.berlin/codemirror/view) | 6.44.2 | MIT | Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@floating-ui/core](https://floating-ui.com) | 1.8.0 | MIT | Copyright (c) 2021-present Floating UI contributors |
| [@floating-ui/dom](https://floating-ui.com) | 1.8.0 | MIT | Copyright (c) 2021-present Floating UI contributors |
| [@floating-ui/utils](https://floating-ui.com) | 0.2.12 | MIT | Copyright (c) 2021-present Floating UI contributors |
| [@iconify-json/lucide](https://lucide.dev) | 1.2.154 | ISC | Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022. |
| [@iconify/svelte](https://github.com/iconify/iconify) | 4.2.0 | MIT | Copyright (c) 2020-PRESENT Vjacheslav Trushkin |
| [@internationalized/date](https://github.com/adobe/react-spectrum/tree/main/packages/@internationalized/date) | 3.12.4 | Apache-2.0 | Copyright 2020 Adobe. All rights reserved. |
| [@lezer/common](https://code.haverbeke.berlin/lezer/common) | 1.5.7 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/cpp](https://code.haverbeke.berlin/lezer/cpp) | 1.1.6 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/css](https://code.haverbeke.berlin/lezer/css) | 1.3.9 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/go](https://code.haverbeke.berlin/lezer/go) | 1.0.3 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/highlight](https://code.haverbeke.berlin/lezer/highlight) | 1.2.5 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/html](https://code.haverbeke.berlin/lezer/html) | 1.3.14 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/java](https://code.haverbeke.berlin/lezer/java) | 1.2.4 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/javascript](https://code.haverbeke.berlin/lezer/javascript) | 1.5.8 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/json](https://github.com/lezer-parser/json) | 1.0.3 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin>, Arun Srinivasan <rulfzid@gmail.com>, and others |
| [@lezer/lr](https://code.haverbeke.berlin/lezer/lr) | 1.4.14 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/markdown](https://code.haverbeke.berlin/lezer/markdown) | 1.8.3 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/php](https://code.haverbeke.berlin/lezer/php) | 1.0.6 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/python](https://code.haverbeke.berlin/lezer/python) | 1.1.22 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/rust](https://code.haverbeke.berlin/lezer/rust) | 1.0.3 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/xml](https://code.haverbeke.berlin/lezer/xml) | 1.0.7 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [@lezer/yaml](https://code.haverbeke.berlin/lezer/yaml) | 1.1.0 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijnh@gmail.com> and others |
| [@marijn/find-cluster-break](https://code.haverbeke.berlin/marijn/find-cluster-break) | 1.0.4 | MIT | Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin> |
| [@sqlite.org/sqlite-wasm](https://github.com/sqlite/sqlite-wasm#readme) | 3.55.0-build1 | Apache-2.0 | By Thomas Steiner (tomac@google.com) |
| [bits-ui](https://github.com/huntabyte/bits-ui) | 2.19.5 | MIT | Copyright (c) 2023 Hunter Johnston |
| [chrono-node](http://github.com/wanasit/chrono) | 2.10.2 | MIT | Copyright (c) 2014, Wanasit Tanakitrungruang |
| [clsx](https://github.com/lukeed/clsx) | 2.1.1 | MIT | Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com) |
| [crelt](https://code.haverbeke.berlin/marijn/crelt) | 1.0.7 | MIT | Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin> |
| [dompurify](https://github.com/cure53/DOMPurify) | 3.5.0 | Apache-2.0 | Copyright Dr.-Ing. Mario Heiderich, Cure53 and contributors |
| [highlight.js](https://highlightjs.org/) | 11.11.2 | BSD-3-Clause | Copyright (c) 2006, Ivan Sagalaev. |
| [inline-style-parser](https://github.com/remarkablemark/inline-style-parser) | 0.2.7 | MIT | Copyright (c) 2012 TJ Holowaychuk <tj@vision-media.ca> |
| [lowlight](https://github.com/wooorm/lowlight) | 3.3.0 | MIT | Copyright (c) Titus Wormer <tituswormer@gmail.com> |
| [orderedmap](https://github.com/marijnh/orderedmap#readme) | 2.1.1 | MIT | Copyright (C) 2016 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-commands](https://code.haverbeke.berlin/prosemirror/prosemirror-commands) | 1.7.2 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-dropcursor](https://code.haverbeke.berlin/prosemirror/prosemirror-dropcursor) | 1.8.4 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-gapcursor](https://github.com/prosemirror/prosemirror-gapcursor) | 1.4.1 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-history](https://code.haverbeke.berlin/prosemirror/prosemirror-history) | 1.5.1 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-inputrules](https://github.com/prosemirror/prosemirror-inputrules) | 1.5.1 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-keymap](https://github.com/prosemirror/prosemirror-keymap) | 1.2.3 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-model](https://code.haverbeke.berlin/prosemirror/prosemirror-model) | 1.25.13 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-state](https://github.com/prosemirror/prosemirror-state) | 1.4.4 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-tables](https://github.com/ProseMirror/prosemirror-tables) | 1.8.5 | MIT | Copyright (C) 2015-2016 by Marijn Haverbeke <marijnh@gmail.com> and others |
| [prosemirror-transform](https://code.haverbeke.berlin/prosemirror/prosemirror-transform) | 1.12.5 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [prosemirror-view](https://code.haverbeke.berlin/prosemirror/prosemirror-view) | 1.42.9 | MIT | Copyright (C) 2015-2017 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [re2js](https://github.com/le0pard/re2js#readme) | 2.10.0 | MIT | Copyright (c) 2023 Oleksii Vasyliev |
| [rope-sequence](https://github.com/marijnh/rope-sequence) | 1.3.4 | MIT | Copyright (C) 2016 by Marijn Haverbeke <marijn@haverbeke.berlin> |
| [runed](https://github.com/svecosystem/runed) | 0.35.1 | MIT | Copyright (c) 2024 Hunter Johnston <https://github.com/huntabyte><br>Copyright (c) 2024 Thomas G. Lopes <https://github.com/tglide> |
| [style-mod](https://code.haverbeke.berlin/marijn/style-mod) | 4.1.5 | MIT | Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |
| [style-to-object](https://github.com/remarkablemark/style-to-object) | 1.0.14 | MIT | Copyright (c) 2017 Menglin "Mark" Xu <mark@remarkablemark.org> |
| [svelte](https://svelte.dev) | 5.61.0 | MIT | Copyright (c) 2016-2026 [Svelte Contributors](https://github.com/sveltejs/svelte/graphs/contributors) |
| [svelte-toolbelt](https://github.com/huntabyte/svelte-toolbelt) | 0.10.7 | MIT | Copyright (c) 2024 Hunter Johnston <https://github.com/huntabyte><br>Copyright (c) 2024 Thomas G. Lopes <https://github.com/tglide> |
| [tabbable](https://github.com/focus-trap/tabbable#readme) | 6.5.3 | MIT | Copyright (c) 2015 David Clark |
| [tailwind-merge](https://github.com/dcastil/tailwind-merge) | 3.7.0 | MIT | Copyright (c) 2021 Dany Castillo |
| [tailwind-variants](https://github.com/heroui-inc/tailwind-variants) | 3.3.1 | MIT | Copyright (c) 2020 Tailwid Variants |
| [tailwindcss](https://tailwindcss.com) | 4.3.5 | MIT | Copyright (c) Tailwind Labs, Inc. |
| [tw-animate-css](https://github.com/Wombosvideo/tw-animate-css#readme) | 1.4.0 | MIT | Copyright (c) 2025 Wombosvideo |
| [typo-js](https://github.com/cfinke/Typo.js#readme) | 1.3.1 | BSD-3-Clause | Copyright (c) 2011, Christopher Finke |
| [w3c-keyname](https://github.com/marijnh/w3c-keyname#readme) | 2.2.8 | MIT | Copyright (C) 2016 by Marijn Haverbeke <marijn@haverbeke.berlin> and others |

### Apache-2.0

@internationalized/date, @sqlite.org/sqlite-wasm, dompurify.

```text
Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2019 Adobe

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```


### BSD-3-Clause

highlight.js, typo-js.

highlight.js:

```text
BSD 3-Clause License

Copyright (c) 2006, Ivan Sagalaev.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

typo-js:

```text
Copyright (c) 2011, Christopher Finke
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
- The name of the author may not be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE AUTHOR FINKE BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```


### ISC

@iconify-json/lucide.

```text
ISC License

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```


### MIT

@capacitor/core, @codemirror/autocomplete, @codemirror/commands, @codemirror/lang-cpp, @codemirror/lang-css, @codemirror/lang-go, @codemirror/lang-html, @codemirror/lang-java, @codemirror/lang-javascript, @codemirror/lang-json, @codemirror/lang-markdown, @codemirror/lang-php, @codemirror/lang-python, @codemirror/lang-rust, @codemirror/lang-sql, @codemirror/lang-xml, @codemirror/lang-yaml, @codemirror/language, @codemirror/legacy-modes, @codemirror/search, @codemirror/state, @codemirror/streamparser, @codemirror/view, @floating-ui/core, @floating-ui/dom, @floating-ui/utils, @iconify/svelte, @lezer/common, @lezer/cpp, @lezer/css, @lezer/go, @lezer/highlight, @lezer/html, @lezer/java, @lezer/javascript, @lezer/json, @lezer/lr, @lezer/markdown, @lezer/php, @lezer/python, @lezer/rust, @lezer/xml, @lezer/yaml, @marijn/find-cluster-break, bits-ui, chrono-node, clsx, crelt, inline-style-parser, lowlight, orderedmap, prosemirror-commands, prosemirror-dropcursor, prosemirror-gapcursor, prosemirror-history, prosemirror-inputrules, prosemirror-keymap, prosemirror-model, prosemirror-state, prosemirror-tables, prosemirror-transform, prosemirror-view, re2js, rope-sequence, runed, style-mod, style-to-object, svelte, svelte-toolbelt, tabbable, tailwind-merge, tailwind-variants, tailwindcss, tw-animate-css, w3c-keyname.

```text
MIT License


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

<!-- end of npm packages -->
