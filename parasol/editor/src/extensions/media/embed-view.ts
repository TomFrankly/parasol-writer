/**
 * A video page (YouTube, Vimeo, Loom, an app's own player) in an editor.
 *
 * When the app describes its embeds' cards (`Embeds.card`), each shows a card first: the poster, a
 * play button, the title and who serves it, in the player's 16:9 box, so nothing moves when the
 * player comes. The player (its iframe, often hundreds of KB of script and timers of its own) is
 * made only when the card is clicked or played from the keyboard, and then starts playing. With
 * `Playback.loadEmbedsNearby` a card also loads its player, without playing, once it comes near the
 * screen and the browser is idle; with `Playback.pauseOffscreen` a player two screens away is told
 * to pause (YouTube's iframe API, which players like it answer); with `Playback.unloadEmbedsAfter` a
 * player that has been far off screen that long goes back to its card, and starts where it was when
 * it loads again.
 *
 * Without `Embeds.card` the block is the player's iframe, `loading="lazy"`, as it always was.
 *
 * Read against AFFiNE BlockSuite's embed blocks (embed-youtube-block.ts): the card's parts (poster,
 * title, provider) and its title kept on the block rather than fetched each time it's drawn come
 * from there. BlockSuite keeps its iframe loaded behind the card; this makes it only on intent.
 */
import type { Node } from 'prosemirror-model';
import type { NodeView } from 'prosemirror-view';
import type { EmbedCard, Embeds, MediaPaths, Playback } from '../../core/services';
import { FAR, NEAR, playIcon, watchNear, whenIdle } from './playback';

/** Who serves a player, by its link: the names the services use for themselves. */
export function providerOf(href: string): string {
	let host = '';
	try {
		host = new URL(href).hostname.replace(/^(www|m)\./, '');
	} catch {
		return '';
	}
	if (host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) return 'YouTube';
	if (host.endsWith('vimeo.com')) return 'Vimeo';
	if (host.endsWith('loom.com')) return 'Loom';
	return host;
}

/** The player's address with these settings added (or changed). */
export function withParams(src: string, params: Record<string, string | number | null>): string {
	let url: URL;
	try {
		url = new URL(src, typeof location === 'undefined' ? 'http://localhost/' : location.href);
	} catch {
		return src;
	}
	for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
	return url.href;
}

const ALLOW = 'autoplay; fullscreen; picture-in-picture; encrypted-media';

export class EmbedView implements NodeView {
	dom: HTMLElement;
	/** The player, once loaded. */
	iframe: HTMLIFrameElement | null = null;
	private card: HTMLButtonElement | null = null;
	private stops: (() => void)[] = [];
	private unloadTimer: ReturnType<typeof setTimeout> | null = null;
	private cancelIdle: (() => void) | null = null;
	/** Where the player was, in seconds, as it last said. */
	private at = 0;
	private onMessage: ((e: MessageEvent) => void) | null = null;

	constructor(
		private node: Node,
		private embeds: Embeds,
		private playback: Playback = {},
		paths?: MediaPaths,
	) {
		const href = String(node.attrs.href);
		const player = embeds.player(href);
		this.dom = document.createElement('div');
		this.dom.className = 'ref-media ref-embed';
		this.dom.setAttribute('data-embed', player ? href : '');
		if (node.attrs.title) this.dom.setAttribute('data-title', String(node.attrs.title));
		if (!embeds.card || !player) {
			// As it always was: the player, loaded lazily by the browser.
			this.dom.append(this.frame(player ?? 'about:blank'));
			return;
		}
		const info: EmbedCard = embeds.card(href) ?? {};
		const title = String(node.attrs.title || info.title || 'Video');
		const provider = info.provider ?? providerOf(href);
		const card = (this.card = document.createElement('button'));
		card.type = 'button';
		card.className = 'ref-embed-card';
		card.setAttribute('aria-label', provider ? `Play ${title} (${provider})` : `Play ${title}`);
		if (info.poster) {
			const img = document.createElement('img');
			img.className = 'ref-embed-still';
			img.alt = '';
			img.setAttribute('loading', 'lazy');
			img.setAttribute('decoding', 'async');
			img.referrerPolicy = 'no-referrer';
			img.src = /^(https?:|data:|blob:|\/)/.test(info.poster) || !paths ? info.poster : paths.url(info.poster);
			card.append(img);
		}
		const caption = document.createElement('span');
		caption.className = 'ref-embed-caption';
		const t = document.createElement('span');
		t.className = 'ref-embed-title';
		t.textContent = title;
		caption.append(t);
		if (provider) {
			const p = document.createElement('span');
			p.className = 'ref-embed-provider';
			p.textContent = provider;
			caption.append(p);
		}
		card.append(playIcon(), caption);
		card.addEventListener('click', (e) => {
			e.preventDefault();
			this.load(true);
		});
		this.dom.append(card);
		if (playback.loadEmbedsNearby) {
			this.stops.push(
				watchNear(this.dom, NEAR, (near) => {
					this.cancelIdle?.();
					this.cancelIdle = near && !this.iframe ? whenIdle(() => this.load(false)) : null;
				}),
			);
		}
		const after = playback.unloadEmbedsAfter;
		const unloads = after != null && after >= 0;
		if (unloads || playback.pauseOffscreen) {
			this.stops.push(
				watchNear(this.dom, FAR, (near) => {
					if (this.unloadTimer) clearTimeout(this.unloadTimer);
					this.unloadTimer = null;
					if (near || !this.iframe) return;
					// Paused once it's two screens away, as a clip is (the player's own pause command).
					if (playback.pauseOffscreen) this.command('pauseVideo');
					if (unloads) this.unloadTimer = setTimeout(() => this.unload(), after);
				}),
			);
		}
	}

	private frame(src: string): HTMLIFrameElement {
		const f = document.createElement('iframe');
		f.src = src;
		f.setAttribute('loading', 'lazy');
		f.setAttribute('allow', ALLOW);
		f.setAttribute('allowfullscreen', '');
		f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
		if (this.node.attrs.title) f.setAttribute('aria-label', String(this.node.attrs.title));
		return f;
	}

	/** Makes the player in the card's place; `play` starts it (a click or the keyboard asked). */
	load(play: boolean) {
		this.cancelIdle?.();
		this.cancelIdle = null;
		if (this.iframe || !this.card) return;
		const player = this.embeds.player(String(this.node.attrs.href));
		if (!player) return;
		// The player is talked to (where it is, pause) when it may be unloaded or paused out of view.
		const keep = this.playback.unloadEmbedsAfter != null || !!this.playback.pauseOffscreen;
		const src = withParams(player, { autoplay: play ? 1 : null, start: this.at >= 1 ? Math.floor(this.at) : null, enablejsapi: keep ? 1 : null });
		const f = (this.iframe = this.frame(src));
		f.removeAttribute('loading');
		const focused = this.card === document.activeElement;
		this.card.replaceWith(f);
		if (focused || play) f.focus();
		if (keep) this.listen(f);
	}

	/**
	 * Hears where the player is: YouTube's iframe API (and players that speak it) answers a
	 * `listening` message with `infoDelivery` messages carrying `currentTime`.
	 */
	private listen(f: HTMLIFrameElement) {
		this.onMessage = (e) => {
			if (e.source !== f.contentWindow) return;
			let data: unknown = e.data;
			if (typeof data === 'string') {
				try {
					data = JSON.parse(data);
				} catch {
					return;
				}
			}
			const t = (data as { info?: { currentTime?: unknown } } | null)?.info?.currentTime;
			if (typeof t === 'number' && Number.isFinite(t)) this.at = t;
		};
		window.addEventListener('message', this.onMessage);
		f.addEventListener('load', () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'));
	}

	/** A command to the player, as YouTube's iframe API takes them (`pauseVideo`, `playVideo`). */
	private command(func: string) {
		this.iframe?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: '' }), '*');
	}

	/** Back to the card: the player and everything it runs are let go. */
	unload() {
		this.unloadTimer = null;
		const f = this.iframe;
		if (!f || !this.card) return;
		if (this.onMessage) window.removeEventListener('message', this.onMessage);
		this.onMessage = null;
		f.replaceWith(this.card);
		f.src = 'about:blank';
		this.iframe = null;
	}
	stopEvent(event: Event) {
		if (event.type.startsWith('drag') || event.type === 'drop') return false;
		const t = event.target as Element | null;
		return !!this.card && !!t && this.card.contains(t);
	}
	ignoreMutation() {
		return true;
	}
	destroy() {
		for (const stop of this.stops) stop();
		this.stops = [];
		this.cancelIdle?.();
		if (this.unloadTimer) clearTimeout(this.unloadTimer);
		if (this.onMessage) window.removeEventListener('message', this.onMessage);
		this.onMessage = null;
		this.iframe = null;
	}
}
