/**
 * The Writing Timer's sounds. Notion takes no audio files with a block, and its frame plays none from
 * an address made in the page, so they come inside the code and play through Web Audio.
 */
import type { TimerPlayer } from '@parasolui/ui/writing'

const SOUNDS: Record<string, () => Promise<{ default: string }>> = {
	'/sounds/timer-start.mp3': () => import('../../../../../public/sounds/timer-start.mp3?inline'),
	'/sounds/timer-end.mp3': () => import('../../../../../public/sounds/timer-end.mp3?inline'),
}
let context: AudioContext | null = null
const decoded = new Map<string, Promise<AudioBuffer>>()
function sound(url: string): Promise<AudioBuffer> {
	let got = decoded.get(url)
	if (!got) {
		got = SOUNDS[url]().then(({ default: src }) => context!.decodeAudioData(Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer))
		decoded.set(url, got)
		got.catch(() => decoded.delete(url))
	}
	return got
}

export const player: TimerPlayer = (url) => {
	let playing: AudioBufferSourceNode | null = null
	/** Counts plays and stops: one asked for before a stop doesn't start after it. */
	let turn = 0
	const stop = () => {
		turn++
		playing?.stop()
		playing = null
	}
	return {
		play(at) {
			stop()
			const mine = turn
			// Made on the first Start: a browser lets sound begin from a click.
			context ??= new AudioContext()
			void context.resume()
			// Without its sound the timer goes on.
			void sound(url).then((buffer) => {
				if (mine !== turn) return
				playing = context!.createBufferSource()
				playing.buffer = buffer
				playing.connect(context!.destination)
				playing.start(0, Math.max(0, at))
			}, () => {})
		},
		stop,
	}
}
