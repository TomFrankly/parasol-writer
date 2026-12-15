/**
 * Puts markup mode on the page in a root of its own, outside the app. Events from its toolbar and
 * panels stop at that root, so an open dialog doesn't see a click or focus outside itself and
 * close, or pull the focus back. Svelte's own handlers sit on the root and still run first.
 */
import { mount, unmount } from 'svelte';
import Markup from './Markup.svelte';
import { configureMarkup, type MarkupOptions } from './state.svelte';

const KEPT_IN = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'touchstart', 'focusin', 'focusout', 'keydown', 'keyup'];

/** Mounts markup's toolbar over the page; returns a function that takes it off again. */
export function mountMarkup(options?: MarkupOptions): () => void {
	if (options) configureMarkup(options);
	const host = document.createElement('div');
	host.setAttribute('data-markup-ui', '');
	// The kit's desktop density, and tooltips drawn over markup's own layer.
	host.className = 'parasol-desktop';
	// Menus, selects and popovers opened from markup's panels portal into the host: above the panels.
	host.style.setProperty('--parasol-z-menu', '2147483500');
	document.body.append(host);
	const root = document.documentElement;
	const zWas = root.style.getPropertyValue('--parasol-z-tooltip');
	root.style.setProperty('--parasol-z-tooltip', '2147483600');
	const app = mount(Markup, { target: host, props: { host } });
	for (const type of KEPT_IN) host.addEventListener(type, (e) => e.stopPropagation());
	return () => {
		void unmount(app);
		host.remove();
		if (zWas) root.style.setProperty('--parasol-z-tooltip', zWas);
		else root.style.removeProperty('--parasol-z-tooltip');
	};
}
