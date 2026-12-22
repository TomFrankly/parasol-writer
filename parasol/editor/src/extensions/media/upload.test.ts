// Files dropped or pasted into a page: pictures and clips always; any other file (a PDF) only with
// `Uploads.files`, kept with its own type and put in as a line linking to it, named after it.
import { describe, expect, it, vi } from 'vitest';
import { doc, editorWith, p } from '../../testing';
import { toMarkdown } from '../../markdown';
import { insertFiles, upload } from './upload';

const pdf = () => new File(['%PDF'], 'Lease.pdf', { type: 'application/pdf' });
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('a file that is not a picture or a clip', () => {
	it('is refused unless the app keeps any file', async () => {
		const kept = vi.fn(async () => 'kept');
		await expect(upload(pdf(), { upload: kept })).rejects.toThrow(/isn't an image or a clip/);
		expect(kept).not.toHaveBeenCalled();
		const errors: string[] = [];
		const view = editorWith(doc(p('Intro<a>')), { editor: { services: { uploads: { upload: kept } } } });
		insertFiles(view, [pdf()], null, (m) => errors.push(m));
		await settle();
		expect(errors).toEqual(["Lease.pdf isn't an image or a clip this can keep"]);
	});

	it('with Uploads.files, is kept with its own type and linked by its name', async () => {
		const kept = vi.fn(async (_file: File, type: string) => `attachments/Lease.pdf#${type}`);
		const view = editorWith(doc(p('Intro<a>')), { editor: { services: { uploads: { upload: kept, files: true } } } });
		const errors: string[] = [];
		insertFiles(view, [pdf()], null, (m) => errors.push(m));
		await settle();
		expect(errors).toEqual([]);
		expect(kept).toHaveBeenCalledWith(expect.any(File), 'application/pdf');
		expect(toMarkdown(view.state.doc)).toContain('[Lease.pdf](attachments/Lease.pdf#application/pdf)');
		// A file with no type is kept as bytes.
		await upload(new File(['x'], 'notes.bin'), { upload: kept, files: true });
		expect(kept).toHaveBeenLastCalledWith(expect.any(File), 'application/octet-stream');
	});

	it('goes in as the app’s own block when Uploads.fileNode gives one, else as the link', async () => {
		const kept = vi.fn(async () => 'attachments/Lease.pdf');
		const fileNode = vi.fn((file: File, src: string, schema: import('prosemirror-model').Schema) =>
			file.type === 'application/pdf' ? schema.nodes.code_block.create(null, schema.text(`pdf ${src}`)) : null,
		);
		const view = editorWith(doc(p('Intro<a>')), { editor: { services: { uploads: { upload: kept, files: true, fileNode } } } });
		insertFiles(view, [pdf(), new File(['x'], 'notes.txt', { type: 'text/plain' })], null, () => {});
		await settle();
		expect(fileNode).toHaveBeenCalledWith(expect.any(File), 'attachments/Lease.pdf', view.state.schema);
		const md = toMarkdown(view.state.doc);
		expect(md).toContain('pdf attachments/Lease.pdf');
		expect(md).toContain('[notes.txt](attachments/Lease.pdf)');
	});
});

describe('several pictures at once', () => {
	const png = (name: string) => new File(['x'], name, { type: 'image/png' });
	const upload = async (file: File) => {
		// The first takes longest: they land in the order they were picked all the same.
		await new Promise((r) => setTimeout(r, file.name === 'a.png' ? 20 : 0));
		return `m/${file.name}`;
	};
	it.each([['an empty line', doc(p('Intro'), p('<a>'))], ['the end of a line', doc(p('Intro<a>'))]])('all land, in order, from %s', async (_, page) => {
		const view = editorWith(page, { editor: { services: { uploads: { upload } } } });
		insertFiles(view, [png('a.png'), png('b.png'), png('c.png')], null, () => {});
		await new Promise((r) => setTimeout(r, 60));
		expect(toMarkdown(view.state.doc).match(/m\/\w/g)).toEqual(['m/a', 'm/b', 'm/c']);
		expect(view.dom.querySelector('.ref-uploading')).toBeNull();
	});
});
