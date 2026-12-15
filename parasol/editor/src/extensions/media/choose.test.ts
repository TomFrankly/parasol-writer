// The app's media chooser (`services.uploads.choose`): what it hands back lands where the caret is.
import { describe, expect, it, vi } from 'vitest';
import { doc, editorWith, expectDoc, img, p } from '../../testing';
import { chooseMedia, hasChooser } from './choose';
import type { ChosenMedia, MediaKind } from '../../core/services';

const withChooser = (body: Parameters<typeof editorWith>[0], choose: (kind: MediaKind) => Promise<string | ChosenMedia | null>) =>
	editorWith(body, { editor: { services: { uploads: { upload: async () => '', choose } } } });

describe('media chooser', () => {
	it('a picture takes an empty line', async () => {
		const view = withChooser(doc(p('a'), p('<>'), p('b')), async () => ({ src: '/media/cat.png', alt: 'Cat' }));
		expect(await chooseMedia(view, 'image')).toBe(true);
		expectDoc(view, doc(p('a'), img('/media/cat.png', 'Cat'), p('b')));
	});

	it('after a line with text, and a line to type on at the end', async () => {
		const choose = vi.fn(async () => '/media/clip.mp4');
		const view = withChooser(doc(p('a<>')), choose);
		await chooseMedia(view, 'video');
		expect(choose).toHaveBeenCalledWith('video');
		expect(view.state.doc.child(1).type.name).toBe('video');
		expect(view.state.doc.child(2).type.name).toBe('paragraph');
	});

	it('cancelled: nothing changes', async () => {
		const view = withChooser(doc(p('a<>')), async () => null);
		expect(await chooseMedia(view, 'image')).toBe(false);
		expectDoc(view, doc(p('a<>')));
	});

	it('a chooser that fails says why', async () => {
		const onerror = vi.fn();
		const view = withChooser(doc(p('<>')), async () => {
			throw new Error('Offline');
		});
		expect(await chooseMedia(view, 'image', onerror)).toBe(false);
		expect(onerror).toHaveBeenCalledWith('Offline');
	});

	it('without one, hasChooser is false (the file picker opens)', () => {
		expect(hasChooser(editorWith(doc(p('<>'))))).toBe(false);
	});
});
