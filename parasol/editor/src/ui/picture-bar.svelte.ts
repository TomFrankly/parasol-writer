/**
 * A picture's bar in the page editor: PictureBar.svelte (the kit's ActionBar with Caption,
 * Alt text and Download, and the alt text flyout), mounted into the frame the media extension's
 * PictureView draws, when PageEditor's `pictureBar` is on (ui/views.ts).
 */
import { mount, unmount } from 'svelte';
import type { PictureControl, PictureDress, PictureLook } from '../extensions/media';
import PictureBar from './PictureBar.svelte';
import { setBlockActions } from './block-actions';

export const pictureBar: NonNullable<PictureDress['bar']> = (frame: HTMLElement, control: PictureControl) => {
	const props = $state<{ look: PictureLook; control: PictureControl; anchor: HTMLElement }>({ look: control.look(), control, anchor: frame });
	const drawn = mount(PictureBar, { target: frame, props });
	setBlockActions(frame, drawn);
	// Its events are its own, not the editor's (PictureView.stopEvent).
	frame.querySelector('.parasol-action-bar')?.setAttribute('data-picture-bar', '');
	return {
		update: (look) => {
			const now = props.look;
			if ((Object.keys(look) as (keyof PictureLook)[]).some((k) => now[k] !== look[k])) props.look = look;
		},
		destroy: () => void unmount(drawn),
	};
};
