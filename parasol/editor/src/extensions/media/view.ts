/**
 * A clip: the browser's own player. Events on the player stay with it, so its controls work; the
 * frame around it selects the block. A looping clip (`loop`) has no controls: it plays by itself,
 * muted, over and over.
 *
 * A clip with a poster (`poster`) shows the poster first, as a button in a box the clip's shape
 * (`width` and `height`), and loads nothing: the player is made when it's played (Play, or Space
 * on the selected block), or near the screen with `Playback.loadClipsNearby`. A clip without one is drawn as it
 * always was. With `Playback.pauseOffscreen`, a clip someone started is paused once it's more than
 * two screens away. When the block goes, its player lets go of the file and the decoder.
 */
import type { Node } from 'prosemirror-model';
import type { NodeView } from 'prosemirror-view';
import type { Playback } from '../../core/services';
import type { MediaPaths } from './paths';
import { FAR, NEAR, playIcon, watchNear, whenIdle } from './playback';
import { clipRatio } from './schema';

export class VideoView implements NodeView {
	dom: HTMLElement;
	/** The player, once there is one. */
	video: HTMLVideoElement | null = null;
	private poster: HTMLButtonElement | null = null;
	private stops: (() => void)[] = [];

	constructor(
		private node: Node,
		private paths: MediaPaths,
		playback: Playback = {},
	) {
		this.dom = document.createElement('div');
		this.dom.className = 'ref-media';
		const { poster, loop, title } = node.attrs;
		const ratio = clipRatio(node.attrs);
		if (ratio) this.dom.style.setProperty('--clip-ratio', ratio);
		if (poster && !loop) {
			this.dom.classList.add('ref-video');
			const button = (this.poster = document.createElement('button'));
			button.type = 'button';
			button.className = 'ref-video-poster';
			button.setAttribute('aria-label', title ? `Play ${title}` : 'Play clip');
			const img = document.createElement('img');
			img.className = 'ref-video-still';
			img.alt = '';
			img.setAttribute('loading', 'lazy');
			img.setAttribute('decoding', 'async');
			img.src = paths.url(String(poster));
			button.append(img, playIcon());
			button.addEventListener('click', (e) => {
				e.preventDefault();
				this.load(true);
			});
			this.dom.append(button);
			if (playback.loadClipsNearby) this.loadNearby();
		} else this.load(false);
		if (playback.pauseOffscreen && !loop) {
			this.stops.push(
				watchNear(this.dom, FAR, (near) => {
					if (!near && this.video && !this.video.paused) this.video.pause();
				}),
			);
		}
	}

	/**
	 * `Playback.loadClipsNearby`: the player is made once the clip is near the screen and the page is
	 * next idle, so a fast scroll past fifty clips doesn't make fifty players mid-scroll.
	 */
	private loadNearby() {
		let near = false;
		let cancel: (() => void) | null = null;
		const stop = watchNear(this.dom, NEAR, (now) => {
			near = now;
			if (now && !cancel && !this.video) cancel = whenIdle(() => ((cancel = null), near && !this.video && this.load(false)));
		});
		this.stops.push(stop, () => cancel?.());
	}

	/** Makes the player (once), in the poster's place, and plays it when asked to. */
	load(play: boolean) {
		if (!this.video) {
			const { node, paths } = this;
			const video = (this.video = document.createElement('video'));
			video.src = paths.url(node.attrs.src);
			video.playsInline = true;
			if (node.attrs.loop) {
				// A looping clip plays by itself, muted, like a moving picture.
				// `defaultMuted` sets the attribute, which autoplay needs before the first frame loads.
				Object.assign(video, { autoplay: true, loop: true, muted: true, defaultMuted: true, preload: 'auto' });
				if (node.attrs.alt) video.setAttribute('aria-label', node.attrs.alt);
			} else {
				video.controls = true;
				video.preload = node.attrs.poster ? 'none' : 'metadata';
				if (node.attrs.poster) video.poster = paths.url(String(node.attrs.poster));
				if (node.attrs.title) video.setAttribute('aria-label', String(node.attrs.title));
			}
			if (clipRatio(node.attrs)) {
				video.width = Number(node.attrs.width);
				video.height = Number(node.attrs.height);
			}
			const focused = !!this.poster && this.poster === document.activeElement;
			if (this.poster) this.poster.replaceWith(video);
			else this.dom.append(video);
			this.poster = null;
			if (focused) video.focus();
		}
		if (play) void this.video.play().catch(() => {});
	}

	stopEvent(event: Event) {
		if (event.type.startsWith('drag') || event.type === 'drop') return false;
		const t = event.target as Element | null;
		return t instanceof HTMLVideoElement || (!!this.poster && !!t && this.poster.contains(t));
	}
	ignoreMutation() {
		return true;
	}
	destroy() {
		for (const stop of this.stops) stop();
		this.stops = [];
		// Lets go of the file and the decoder now, rather than when the element is collected.
		const v = this.video;
		if (v) {
			try {
				v.pause();
				v.removeAttribute('src');
				v.load();
			} catch {
				// A DOM without media (tests): nothing to let go of.
			}
		}
	}
}
