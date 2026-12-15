// Shared, counted object URLs for pictures kept as files.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdObjectUrl, objectUrlCount, releaseObjectUrl, RELEASE_GRACE_MS } from './object-urls';

describe('object URLs', () => {
	let made = 0;
	const revoked: string[] = [];
	beforeEach(() => {
		vi.useFakeTimers();
		made = 0;
		revoked.length = 0;
		URL.createObjectURL = () => `blob:test/${++made}`;
		URL.revokeObjectURL = (url: string) => void revoked.push(url);
	});
	afterEach(() => vi.useRealTimers());
	const blob = () => Promise.resolve(new Blob(['x']));

	it('one URL for every view of the same picture', async () => {
		const a = await holdObjectUrl('p1', blob);
		const b = await holdObjectUrl('p1', blob);
		expect(a).toBe(b);
		expect(made).toBe(1);
		expect(objectUrlCount('p1')).toBe(2);
		releaseObjectUrl('p1');
		releaseObjectUrl('p1');
		await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS + 1);
	});

	it('revoked only after the last view lets go and the grace period passes', async () => {
		const url = await holdObjectUrl('p2', blob);
		releaseObjectUrl('p2');
		await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS - 1);
		expect(revoked).toEqual([]);
		await vi.advanceTimersByTimeAsync(2);
		expect(revoked).toEqual([url]);
	});

	it('a view that comes back within the grace period reuses the URL', async () => {
		const url = await holdObjectUrl('p3', blob);
		releaseObjectUrl('p3');
		await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS / 2);
		expect(await holdObjectUrl('p3', blob)).toBe(url);
		await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS * 2);
		expect(revoked).toEqual([]);
		expect(made).toBe(1);
		releaseObjectUrl('p3');
		await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS + 1);
		expect(revoked).toEqual([url]);
	});
});
