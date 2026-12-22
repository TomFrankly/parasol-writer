/**
 * Pictures and clips: paste one, drop one, or pick a file. The file goes to the editor's uploader
 * (its `services.uploads`, or the default set with setUploader), which answers with what the
 * document stores. While a file is on its way a placeholder marks where it will land, so typing
 * meanwhile doesn't move it.
 *
 * Files are taken before any other paste handler.
 */
import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { servicesOf } from '../../core/runtime';
import { afterBlock } from '../../model/blocks';
import { resolveServices, setDefault, type Uploader, type Uploads } from '../../core/services';

export type { Uploader } from '../../core/services';

const TYPE_BY_EXT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
/** What the file picker offers. */
export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml,video/mp4,video/webm,video/quicktime,.mov,.m4v';

/** A file's type as the server knows it, or null if it's something we don't keep. */
export function mediaType(file: File): string | null {
	const byExt = TYPE_BY_EXT[file.name.split('.').pop()?.toLowerCase() ?? ''];
	const known = Object.values(TYPE_BY_EXT);
	return known.includes(file.type) ? file.type : (byExt ?? null);
}

/** Sets where pictures and clips go (an app's server, a store), for every editor not given its own `services.uploads`. */
export const setUploader = (u: Uploader): void => setDefault('uploads', { upload: u });

/** Keeps a file, and resolves to what the document stores. Rejects with a sentence to show. */
export async function upload(file: File, uploads?: Uploads): Promise<string> {
	const keeper = uploads ?? resolveServices().uploads;
	const type = mediaType(file) ?? (keeper.files ? file.type || 'application/octet-stream' : null);
	if (!type) throw new Error(`${file.name || 'That file'} isn't an image or a clip this can keep (png, jpg, gif, webp, avif, svg, mp4, webm, mov)`);
	return keeper.upload(file, type);
}

type Pending = { add: { id: object; pos: number; label: string } } | { remove: { id: object } } | { after: { pos: number; end: number } };
const pendingKey = new PluginKey<DecorationSet>('editor-uploads');

const marker = (el: HTMLElement, pos: number, id: object) => Decoration.widget(pos, el, { id, el, side: -1 });

/** The "Saving …" markers, kept in place as the document changes around them. */
export function pendingPlugin(): Plugin {
	return new Plugin<DecorationSet>({
		key: pendingKey,
		state: {
			init: () => DecorationSet.empty,
			apply(tr, set) {
				const action = tr.getMeta(pendingKey) as Pending | undefined;
				// Files still on their way to the place one just took: they go after it, not away with the line it replaced.
				const behind = action && 'after' in action ? set.find(action.after.pos, action.after.pos) : [];
				set = set.remove(behind).map(tr.mapping, tr.doc);
				if (action && 'after' in action) set = set.add(tr.doc, behind.map((d) => marker(d.spec.el, action.after.end, d.spec.id)));
				if (action && 'add' in action) {
					const el = document.createElement('div');
					el.className = 'ref-uploading';
					el.textContent = action.add.label;
					set = set.add(tr.doc, [marker(el, action.add.pos, action.add.id)]);
				} else if (action && 'remove' in action) {
					set = set.remove(set.find(undefined, undefined, (spec) => spec.id === action.remove.id));
				}
				return set;
			},
		},
		props: { decorations: (state) => pendingKey.getState(state) },
	});
}

const nodeFor = (view: EditorView, file: File, src: string): Node => {
	const { nodes, marks } = view.state.schema;
	const type = mediaType(file);
	if (!type) {
		// Another kept file (Uploads.files): the app's own block for it, or a line linking to it, named after it.
		const own = servicesOf(view.state).uploads.fileNode?.(file, src, view.state.schema);
		if (own) return own;
		const name = file.name || 'File';
		return nodes.paragraph.create(null, marks.link ? view.state.schema.text(name, [marks.link.create({ href: src })]) : view.state.schema.text(name));
	}
	return type.startsWith('video/') ? nodes.video.create({ src }) : nodes.image.create({ src, alt: file.name.replace(/\.[^.]+$/, '') });
};

/**
 * Keeps each file and puts it in the document: at `pos` (a drop), or where the caret is.
 * `onerror` hears about a file that couldn't be kept.
 */
export function insertFiles(view: EditorView, files: File[], pos: number | null, onerror: (message: string) => void): void {
	const uploads = servicesOf(view.state).uploads;
	// Several files land in the order they were picked, however long each takes.
	let before: Promise<void> = Promise.resolve();
	for (const file of files) {
		if (!mediaType(file) && !uploads.files) {
			onerror(`${file.name || 'That file'} isn't an image or a clip this can keep`);
			continue;
		}
		const id = {};
		// A marker at the end of the caret's block (or at the drop point) holds the place.
		const { $from } = view.state.selection;
		const at = pos ?? afterBlock($from);
		view.dispatch(view.state.tr.setMeta(pendingKey, { add: { id, pos: at, label: `Saving ${file.name || 'file'}…` } } satisfies Pending).setMeta('addToHistory', false));
		const kept = upload(file, uploads);
		kept.catch(() => {}); // it is heard below, on the file's turn
		before = before.then(() => kept).then(
			(src) => {
				if (view.isDestroyed) return;
				const found = pendingKey.getState(view.state)?.find(undefined, undefined, (spec) => spec.id === id)[0];
				const tr = view.state.tr.setMeta(pendingKey, { remove: { id } } satisfies Pending);
				if (!found) return view.dispatch(tr);
				const node = nodeFor(view, file, src);
				view.dispatch(tr);
				// Pasted or dropped on an empty line: the picture takes the line's place.
				const before = view.state.doc.resolve(found.from).nodeBefore;
				const emptyLine = !!before && before.isTextblock && before.content.size === 0 && !before.type.spec.code;
				insertBlocksAt(view, emptyLine ? found.from - before.nodeSize : found.from, found.from, node);
			},
			(e: Error) => {
				if (view.isDestroyed) return;
				view.dispatch(view.state.tr.setMeta(pendingKey, { remove: { id } } satisfies Pending).setMeta('addToHistory', false));
				onerror(e.message);
			},
		);
	}
}

function insertBlocksAt(view: EditorView, from: number, to: number, node: Node) {
	const atEnd = to >= view.state.doc.content.size;
	// Always leave a line to type on under a picture or a clip at the end.
	const after = { pos: to, end: from + node.nodeSize };
	view.dispatch(view.state.tr.replaceWith(from, to, atEnd ? [node, view.state.schema.nodes.paragraph.create()] : [node]).setMeta(pendingKey, { after } satisfies Pending).scrollIntoView());
}

const filesOf = (data: DataTransfer | null): File[] => [...(data?.files ?? [])].filter((f) => f.size > 0);

/** Pasted and dropped files, taken before any other handler but the HTML cleaning and picture-only HTML sees the paste. */
export function filesHandlers(onerror: (message: string) => void) {
	return {
		handlePaste(view: EditorView, event: ClipboardEvent) {
			const files = filesOf(event.clipboardData);
			if (!files.length) return false;
			// A copied spreadsheet or document comes with a picture of itself; its text is the better paste.
			if (event.clipboardData?.getData('text/plain') && !files.some((f) => mediaType(f)?.startsWith('video/')) && event.clipboardData.getData('text/html') && !/<img/i.test(event.clipboardData.getData('text/html'))) return false;
			event.preventDefault();
			insertFiles(view, files, null, onerror);
			return true;
		},
		handleDrop(view: EditorView, event: DragEvent, _slice: unknown, moved: boolean) {
			if (moved) return false;
			const files = filesOf(event.dataTransfer);
			if (!files.length) return false;
			event.preventDefault();
			const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
			const $hit = hit ? view.state.doc.resolve(hit.pos) : null;
			// Between blocks: after the block the pointer is in.
			insertFiles(view, files, $hit ? afterBlock($hit) : null, onerror);
			return true;
		},
	};
}

/** Takes pasted and dropped files before any other handler sees the paste (the old media.ts export). */
export function buildMediaPlugins(onerror: (message: string) => void): Plugin[] {
	return [pendingPlugin(), new Plugin({ props: filesHandlers(onerror) })];
}
