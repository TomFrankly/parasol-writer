/**
 * @parasolui/uploads: one safe way in for files people drop, paste or pick.
 *
 *   const { files, rejected } = await takeFiles(event, { kinds: ['image', 'svg'], maxFiles: 20 });
 *
 * See take.ts for the steps every file goes through. Cleaning an SVG needs a DOM: the browser's,
 * or in Node and workers one passed to `setSvgWindow` (see svg.ts).
 */
export { takeFiles, takeFile, cleanFile, dragHasFiles, pasteHasFiles, rejectionMessage, safeName } from './take';
export type { UploadRule, Upload, Rejection, RejectReason, FileSource } from './take';
export { KINDS, acceptOf, kindOf, matchKind, extensionOf, formatBytes } from './kinds';
export type { UploadKind, KindName } from './kinds';
export { sniffType, looksLikeSvg, EXTENSION, SNIFF_BYTES } from './sniff';
export type { SniffedType } from './sniff';
export { sanitizeSvg, cleanCss, setSvgWindow } from './svg';
export type { SvgWindow } from './svg';
export { stripMetadata, stripJpeg, stripPng, stripWebp, removeGps } from './metadata';
export type { MetadataLevel } from './metadata';
