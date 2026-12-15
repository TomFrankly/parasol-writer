# @parasolui/uploads

The one way files come in. Every drop zone, paste handler and file picker hands its event (or
input) to `takeFiles` with the kinds it wants, and gets back only clean files:

```ts
import { takeFiles, acceptOf, rejectionMessage } from '@parasolui/uploads';

const PHOTOS = { kinds: ['image', 'svg'], maxFiles: 50 } as const;

async function ondrop(e: DragEvent) {
	e.preventDefault();
	const { files, rejected } = await takeFiles(e, PHOTOS); // files are read before the first await
	const problem = rejectionMessage(rejected);
	if (problem) toast(problem);
	add(files);
}
// <input type="file" accept={acceptOf(PHOTOS.kinds)} onchange={(e) => take(e)}>
```

Each file:

1. **Count and size.** At most `maxFiles`; none empty; within the kind's `maxBytes` and the rule's.
2. **Real type.** Read from the first bytes (`sniffType`), never from the name or the browser's
   type. A kind can also require extensions, for formats that share a type (a `.sketch` file is a zip).
3. **Cleaned.** SVG goes through DOMPurify's SVG profile plus stricter link and CSS rules
   (`sanitizeSvg`: no scripts, handlers, `foreignObject`, animations, outside links, CSS `url()`
   or `@import` to other files, or doctype entities). JSON must parse. JPEG, PNG and
   WebP lose metadata without re-encoding (`stripMetadata`): `location` (default) drops GPS, XMP,
   IPTC and comments; `all` keeps only what drawing needs plus a JPEG's orientation.
4. **Renamed.** No folders or unsafe characters, at most 120 characters, and the extension of
   what the file really is.

Files fetched from the web go through `cleanFile(blob, name, rule)`.

Built-in kinds: `image` (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO), `svg`, `psd`, `pdf`, `video`,
`audio`, `font`, `json`, `text`, `zip`. An app adds its own as an `UploadKind` object.

## SVG needs a DOM

`sanitizeSvg` (and so `takeFiles` with the `svg` kind) parses with DOMPurify, which needs a DOM.
In the browser it uses `window`. In Node or a worker, pass a window first:

```ts
import { JSDOM } from 'jsdom';
import { setSvgWindow, type SvgWindow } from '@parasolui/uploads';

setSvgWindow(new JSDOM('').window as unknown as SvgWindow);
```

Without one, `sanitizeSvg` throws rather than letting an SVG through unchecked. Everything else in
the package (type sniffing, limits, metadata stripping) needs no DOM.
