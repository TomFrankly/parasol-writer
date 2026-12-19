import { describe, expect, it } from 'vitest'
import { isAudio } from './audio-embeds.svelte'

describe('isAudio', () => {
	it('knows audio by its file name, and leaves clips and pictures alone', () => {
		expect(isAudio('attachments/Recording%202026-12-18.m4a')).toBe(true)
		expect(isAudio('a.MP3?x=1')).toBe(true)
		expect(isAudio('talk.weba')).toBe(true)
		expect(isAudio('clip.webm')).toBe(false)
		expect(isAudio('clip.mp4')).toBe(false)
		expect(isAudio('photo.png')).toBe(false)
		expect(isAudio(null)).toBe(false)
	})
})
