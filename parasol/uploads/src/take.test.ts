// jsdom (the default): sanitizeSvg cleans SVGs in its window.
import { describe, expect, it } from 'vitest';
import { acceptOf, KINDS, type UploadKind } from './kinds';
import { cleanFile, rejectionMessage, safeName, takeFiles } from './take';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0]);
const file = (parts: BlobPart[], name: string, type = '') => new File(parts, name, { type });
/** A file's text; jsdom's File has no `text()`. */
const textOf = (blob: Blob) =>
	new Promise<string>((resolve) => {
		const r = new FileReader();
		r.onload = () => resolve(r.result as string);
		r.readAsText(blob);
	});
const SKETCH: UploadKind = { id: 'sketch', label: 'Sketch files', types: ['application/zip'], extensions: ['sketch'], maxBytes: 1024 };

describe('takeFiles', () => {
	it('takes files whose bytes match a wanted kind, whatever they claim', async () => {
		const { files, rejected } = await takeFiles([file([PNG], 'a.png', 'image/png'), file(['MZ\x90\0'], 'b.png', 'image/png'), file([PNG], 'c.txt', 'text/plain')], { kinds: ['image'] });
		expect(files.map((f) => [f.name, f.type])).toEqual([
			['a.png', 'image/png'],
			['c.png', 'image/png']
		]);
		expect(rejected).toEqual([{ name: 'b.png', reason: 'type', message: '“b.png” can’t be added here (Images only)' }]);
	});

	it('keeps to the count and size limits', async () => {
		const many = [1, 2, 3].map((n) => file([PNG], `${n}.png`));
		const { files, rejected } = await takeFiles(many, { kinds: ['image'], maxFiles: 2, maxBytes: 10 });
		expect(files).toEqual([]);
		expect(rejected.map((r) => r.reason)).toEqual(['count', 'size', 'size']);
		expect(rejectionMessage(rejected)).toBe('Only 2 files at a time. 2 files couldn’t be added');
	});

	it('cleans SVGs and turns away ones that are not SVG documents', async () => {
		const { files, rejected } = await takeFiles([file(['<svg onload="x()"><script>1</script><rect/></svg>'], 'a.svg'), file(['<html></html>'], 'b.svg')], { kinds: ['svg'] });
		expect(await textOf(files[0])).toBe('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
		expect(files[0].type).toBe('image/svg+xml');
		expect(rejected[0].reason).toBe('type');
	});

	it('needs the extension for kinds that share a type', async () => {
		const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
		const { files, rejected } = await takeFiles([file([zip], 'drawing.sketch'), file([zip], 'other.zip')], { kinds: [SKETCH] });
		expect(files.map((f) => f.name)).toEqual(['drawing.sketch']);
		expect(rejected[0].message).toBe('“other.zip” can’t be added here (Sketch files only)');
	});

	it('turns away JSON that does not parse', async () => {
		const out = await cleanFile(file(['{"a":'], 'x.json'), 'x.json', { kinds: ['json'] });
		expect(out).toMatchObject({ reason: 'unreadable' });
	});

	it('turns away empty files', async () => {
		expect(await cleanFile(file([], 'x.png'), 'x.png', { kinds: ['image'] })).toMatchObject({ reason: 'empty' });
	});
});

describe('safeName', () => {
	it('drops folders and unsafe characters and fixes the extension', () => {
		expect(safeName('../../etc/pass\u0000wd.png', 'jpg')).toBe('passwd.jpg');
		expect(safeName('photo.JPEG', 'jpg')).toBe('photo.JPEG'.replace('JPEG', 'jpeg'));
		expect(safeName('evil‮gnp.exe', 'png')).toBe('evilgnp.png');
		expect(safeName('', 'png')).toBe('file.png');
		expect(safeName('notes.md', 'txt')).toBe('notes.md');
	});
});

describe('acceptOf', () => {
	it('lists what a picker should offer', () => {
		expect(acceptOf(['svg', SKETCH])).toBe('image/svg+xml,.svg,application/zip,.sketch');
		expect(acceptOf(['image'])).toContain('image/webp');
		expect(KINDS.image.types).not.toContain('image/svg+xml');
	});
});
