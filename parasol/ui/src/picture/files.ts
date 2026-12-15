/**
 * A picture as a file: a PNG of it for the clipboard (which every app pastes), and the name to
 * save it under. Shared by the picture actions (picture/actions.ts) and the lightbox's toolbar.
 */
export function rasterToPng(blob: Blob): Promise<Blob> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(blob);
		const image = new Image();
		image.onload = () => {
			const canvas = document.createElement('canvas');
			canvas.width = image.naturalWidth || 1;
			canvas.height = image.naturalHeight || 1;
			const context = canvas.getContext('2d');
			if (!context) {
				URL.revokeObjectURL(url);
				reject(new Error('Canvas unavailable.'));
				return;
			}
			context.drawImage(image, 0, 0);
			canvas.toBlob((png) => {
				URL.revokeObjectURL(url);
				if (png) resolve(png);
				else reject(new Error('PNG export failed.'));
			}, 'image/png');
		};
		image.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Image decode failed.'));
		};
		image.src = url;
	});
}

export function downloadName(src: string, alt: string, mime: string): string {
	let base = '';
	try {
		const path = new URL(src).pathname.split('/').pop() || '';
		base = decodeURIComponent(path);
	} catch {
		base = '';
	}
	if (!base || base === '/') base = alt.trim() || 'image';
	if (!base.includes('.') && mime.startsWith('image/')) {
		const ext = mime.slice('image/'.length).replace('jpeg', 'jpg').split('+')[0];
		if (ext) base = `${base}.${ext}`;
	}
	return base.replace(/[^\w.\- ]+/g, '_') || 'image';
}
