/**
 * A video page's card (embed-view.ts): no player until it's played, then the player in its place,
 * starting; back to the card after a while far away, where it was.
 */
import type { Node } from 'prosemirror-model';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { schema } from '../../presets/page';
import type { Embeds } from '../../core/services';
import { EmbedView, providerOf, withParams } from './embed-view';
import { fromMarkdown, writeMarkdown } from '../../markdown';

const href = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const node = (attrs: Record<string, unknown> = {}) => schema.nodes.embed.create({ href, ...attrs }) as Node;
const player = (h: string) => (h.includes('youtube') ? 'https://player.test/embed/aqz-KE-bpKQ' : null);
const withCard: Embeds = { player, card: () => ({ poster: 'https://img.test/still.jpg' }) };

afterEach(() => {
	document.body.innerHTML = '';
	vi.useRealTimers();
});

describe('a video page without cards', () => {
	it('is its player, loaded lazily, as before', () => {
		const v = new EmbedView(node(), { player });
		const f = v.dom.querySelector('iframe')!;
		expect(f.getAttribute('src')).toBe('https://player.test/embed/aqz-KE-bpKQ');
		expect(f.getAttribute('loading')).toBe('lazy');
		expect(v.dom.querySelector('button')).toBeNull();
	});
});

describe('a video page’s card', () => {
	it('shows the poster, the title and who serves it, and no player', () => {
		const v = new EmbedView(node({ title: 'Big Buck Bunny' }), withCard);
		expect(v.dom.querySelector('iframe')).toBeNull();
		const card = v.dom.querySelector('button.ref-embed-card')!;
		expect(card.getAttribute('aria-label')).toBe('Play Big Buck Bunny (YouTube)');
		expect(card.querySelector('img')!.getAttribute('src')).toBe('https://img.test/still.jpg');
		expect(card.querySelector('img')!.getAttribute('loading')).toBe('lazy');
		expect(card.querySelector('.ref-embed-title')!.textContent).toBe('Big Buck Bunny');
		expect(card.querySelector('.ref-embed-provider')!.textContent).toBe('YouTube');
	});

	it('takes its title from the app when the block has none', () => {
		const v = new EmbedView(node(), { player, card: () => ({ title: 'From the app', provider: 'Tube' }) });
		expect(v.dom.querySelector('button')!.getAttribute('aria-label')).toBe('Play From the app (Tube)');
	});

	it('makes the player on a click, playing, and focuses it', () => {
		const v = new EmbedView(node(), withCard);
		document.body.append(v.dom);
		(v.dom.querySelector('button') as HTMLButtonElement).click();
		const f = v.dom.querySelector('iframe')!;
		expect(new URL(f.src).searchParams.get('autoplay')).toBe('1');
		expect(f.getAttribute('allow')).toContain('autoplay');
		expect(f.hasAttribute('loading')).toBe(false);
		expect(document.activeElement).toBe(f);
		expect(v.dom.querySelector('button')).toBeNull();
	});

	it('keeps its events from the editor, apart from dragging', () => {
		const v = new EmbedView(node(), withCard);
		const button = v.dom.querySelector('button')!;
		expect(v.stopEvent({ type: 'mousedown', target: button } as unknown as Event)).toBe(true);
		expect(v.stopEvent({ type: 'dragstart', target: button } as unknown as Event)).toBe(false);
		expect(v.stopEvent({ type: 'mousedown', target: v.dom } as unknown as Event)).toBe(false);
	});

	it('goes back to its card, and starts where it was when played again', () => {
		const v = new EmbedView(node(), withCard, { unloadEmbedsAfter: 1000 });
		document.body.append(v.dom);
		v.load(true);
		const f = v.dom.querySelector('iframe')!;
		expect(new URL(f.src).searchParams.get('enablejsapi')).toBe('1');
		// The player says where it is (YouTube's infoDelivery).
		window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event: 'infoDelivery', info: { currentTime: 42.7 } }), source: f.contentWindow }));
		v.unload();
		expect(v.dom.querySelector('iframe')).toBeNull();
		expect(v.dom.querySelector('button.ref-embed-card')).not.toBeNull();
		v.load(true);
		expect(new URL(v.dom.querySelector('iframe')!.src).searchParams.get('start')).toBe('42');
	});

	it('with pauseOffscreen, tells a playing player to pause once it is far off screen', async () => {
		const far: ((e: { target: Element; isIntersecting: boolean }[]) => void)[] = [];
		vi.stubGlobal(
			'IntersectionObserver',
			class {
				constructor(cb: (e: { target: Element; isIntersecting: boolean }[]) => void, o: IntersectionObserverInit) {
					if (o.rootMargin === '200% 0px') far.push(cb);
				}
				observe() {}
				unobserve() {}
			},
		);
		try {
			// A fresh copy, so its observers are made with this stand-in.
			vi.resetModules();
			const { EmbedView } = await import('./embed-view');
			const v = new EmbedView(node(), withCard, { pauseOffscreen: true });
			document.body.append(v.dom);
			v.load(true);
			const f = v.dom.querySelector('iframe')!;
			expect(new URL(f.src).searchParams.get('enablejsapi')).toBe('1');
			const post = vi.spyOn(f.contentWindow!, 'postMessage');
			expect(far).toHaveLength(1);
			far.forEach((cb) => cb([{ target: v.dom, isIntersecting: false }]));
			expect(post).toHaveBeenCalledWith(JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }), '*');
			// Paused, not unloaded: no unloadEmbedsAfter.
			expect(v.dom.querySelector('iframe')).toBe(f);
			v.destroy();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('ignores other windows’ messages', () => {
		const v = new EmbedView(node(), withCard, { unloadEmbedsAfter: 1000 });
		document.body.append(v.dom);
		v.load(false);
		window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ info: { currentTime: 99 } }), source: window }));
		v.unload();
		v.load(false);
		expect(new URL(v.dom.querySelector('iframe')!.src).searchParams.get('start')).toBeNull();
	});
});

describe('the parts', () => {
	it('names who serves a player as they name themselves', () => {
		expect(providerOf('https://youtu.be/x')).toBe('YouTube');
		expect(providerOf('https://www.youtube-nocookie.com/embed/x')).toBe('YouTube');
		expect(providerOf('https://vimeo.com/1')).toBe('Vimeo');
		expect(providerOf('https://www.loom.com/share/x')).toBe('Loom');
		expect(providerOf('https://video.example.com/x')).toBe('video.example.com');
		expect(providerOf('not a link')).toBe('');
	});

	it('adds settings to a player’s address, keeping its own', () => {
		expect(withParams('https://p.test/e/1?start=5', { autoplay: 1, start: null })).toBe('https://p.test/e/1?start=5&autoplay=1');
		expect(withParams('https://p.test/e/1?start=5', { start: 30 })).toBe('https://p.test/e/1?start=30');
	});
});

describe('in Markdown', () => {
	it('keeps a video page’s title', () => {
		const md = '![video](https://www.youtube.com/watch?v=aqz-KE-bpKQ "Big Buck Bunny")\n';
		const d = fromMarkdown(md, schema);
		expect(d.firstChild!.type.name).toBe('embed');
		expect(d.firstChild!.attrs.title).toBe('Big Buck Bunny');
		expect(writeMarkdown(d)).toBe(md);
	});

	it('writes a video page without a title as before', () => {
		const md = '![video](https://www.youtube.com/watch?v=aqz-KE-bpKQ)\n';
		expect(writeMarkdown(fromMarkdown(md, schema))).toBe(md);
	});
});
