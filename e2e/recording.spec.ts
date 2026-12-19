import { expect, test } from '@playwright/test'

// A microphone that isn't one: Chromium's own test tone, allowed without asking.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }, permissions: ['microphone'] })

test('Audio recording in the / menu records into the note, and the recording is still there after a reload', async ({ page }) => {
	test.setTimeout(90_000)
	const errors: string[] = []
	page.on('pageerror', (e) => errors.push(e.message))
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	const text = page.locator('.ProseMirror').last()
	if (!(await text.isVisible().catch(() => false))) await page.getByTestId('notes-list').getByText('Welcome').first().click()
	await text.getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('/audio')
	await page.keyboard.press('Enter')

	// The record screen: the time runs, Pause holds it, Resume goes on.
	await expect(page.getByTestId('recorder-state')).toHaveText('Recording')
	await expect(page.getByTestId('recorder-time')).toHaveText('00:02', { timeout: 10000 })
	await page.getByTestId('recorder-pause').click()
	await expect(page.getByTestId('recorder-state')).toHaveText('Paused')
	await page.getByTestId('recorder-resume').click()
	await expect(page.getByTestId('recorder-state')).toHaveText('Recording')
	await page.getByTestId('recorder-done').click()
	await expect(page.getByTestId('recorder')).toBeHidden()

	// It's in the note, named by when it was made, and it plays.
	const player = page.getByTestId('audio-embed-player')
	await expect(player).toBeVisible()
	await expect(page.getByTestId('audio-embed')).toContainText(/Recording \d{4}-\d\d-\d\d/)
	const seconds = await player.evaluate((a: HTMLAudioElement) => new Promise<number>((done) => (a.readyState ? done(a.duration) : a.addEventListener('loadedmetadata', () => done(a.duration)))))
	expect(seconds).toBeGreaterThan(1.5)

	// Kept in the workspace, not only on the page.
	await page.waitForTimeout(1500)
	await page.reload()
	await expect(page.getByTestId('audio-embed-player')).toBeVisible({ timeout: 15000 })
	expect(errors).toEqual([])
})

test('Discard throws a recording away', async ({ page }) => {
	test.setTimeout(60_000)
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/')
	await page.getByTestId('workspace-kind-database').click()
	await page.getByTestId('welcome-create').click()
	await expect(page.getByTestId('notes-list')).toBeAttached({ timeout: 15000 })
	const text = page.locator('.ProseMirror').last()
	if (!(await text.isVisible().catch(() => false))) await page.getByTestId('notes-list').getByText('Welcome').first().click()
	await text.getByText('Delete this note whenever you like.').click()
	await page.keyboard.press('End')
	await page.keyboard.press('Enter')
	await page.keyboard.type('/audio')
	await page.keyboard.press('Enter')
	await expect(page.getByTestId('recorder-time')).toHaveText('00:01', { timeout: 10000 })
	// X throws a short one away at once.
	await page.getByTestId('recorder-discard').click()
	await expect(page.getByTestId('recorder')).toBeHidden()
	await expect(page.getByTestId('audio-embed')).toHaveCount(0)
})
