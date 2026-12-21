/**
 * Recording audio into a note. In the phone app the shell records (RecorderPlugin,
 * ios/App/App/Recorder.swift): it keeps going with the screen locked, survives a call, and can
 * turn the recording into text on the phone. In a browser the browser records (MediaRecorder),
 * with no text.
 *
 * `recorder.begin(target)` starts; the record screen (panes/RecorderSheet.svelte) shows while
 * `recorder.state` isn't idle and drives the rest.
 */
import { cssHex, isNativeApp } from '../native'

/** Where a finished recording goes: the editor that asked for it (lib/editor/audio-embeds). */
export type RecordingTarget = {
	/** Keeps the file with the note, and resolves to its address there. */
	save(file: File): Promise<string>
	/** Puts the audio block in the note. */
	insert(src: string, name: string): void
	/** Puts the recording's words under its block, a paragraph for each stretch of speech. */
	transcript(src: string, parts: string[]): void
}

/** What the shell says while it records: the words so far, and whether it can write words at all. */
type Heard = {
	words(settled: string, draft: string): void
	speech(status: Speech, message?: string): void
	/** It was stopped from outside the app (the Lock Screen's Stop): what `stop` would have answered. */
	stopped(done: () => Promise<Done | null>): void
	/** A button on the shell's own record sheet. */
	card(action: 'stop' | 'discard' | 'skip'): void
}
/** ready: words can be written. downloading: iOS is fetching its speech model. failed: that didn't work. unavailable: this device can't. */
export type Speech = 'ready' | 'downloading' | 'failed' | 'unavailable'

type Done = { file: File; /** The words heard live, when they cover the whole recording. */ words?: string[]; transcribe?: () => Promise<string[]>; forget?: () => void }

/** What records: the shell's recorder or the browser's. */
type Backend = {
	start(update: (elapsed: number, level: number, paused: boolean) => void, heard: Heard): Promise<void>
	pause(): void
	resume(): void
	/** Ends it. Null when it was thrown away, or was too short or silent to keep. */
	stop(keep: boolean): Promise<Done | null>
	/** Where the shell draws the record card itself: tells it how far along the recording is. */
	card?(state: string): void
}

const two = (n: number) => String(n).padStart(2, '0')
/** "Recording 2026-12-18 21.04.05": a name that sorts by when it was made and is a legal file name everywhere. */
function recordingName(at = new Date()): string {
	return `Recording ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}`
}

type NativeRecorder = {
	start(options: { colors: CardColors }): Promise<void>
	card(options: { state: string }): Promise<void>
	pause(): Promise<void>
	resume(): Promise<void>
	stop(options: { keep: boolean }): Promise<Stopped>
	transcription(options: { language?: string }): Promise<{ status: string }>
	transcribe(options: { path: string }): Promise<{ parts: string[] }>
	remove(options: { path: string }): Promise<void>
	addListener(event: 'update', listener: (now: { state: string; elapsed: number; level: number }) => void): Promise<Listener>
	addListener(event: 'captions', listener: (now: { final: string; draft: string }) => void): Promise<Listener>
	addListener(event: 'speech', listener: (now: { status: Speech; message?: string }) => void): Promise<Listener>
	addListener(event: 'stopped', listener: (done: Stopped) => void): Promise<Listener>
	addListener(event: 'card', listener: (pressed: { action: 'stop' | 'discard' | 'skip' }) => void): Promise<Listener>
}
type Listener = { remove(): Promise<void> }
type Stopped = { discarded?: boolean; path?: string; duration?: number; words?: string; wordsComplete?: boolean }

/** Words as paragraphs: the shell separates them with a blank line. */
const paragraphs = (words: string) => words.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
type CardColors = { background: string; foreground: string; muted: string; border: string; destructive: string; chart: string[] }

/** The theme's colors as `#rrggbb`, for the shell's record sheet: it is drawn outside the page, so it can't read the tokens. */
function cardColors(): CardColors {
	const hex = (token: string) => cssHex(`var(${token})`)
	return {
		background: hex('--background'),
		foreground: hex('--foreground'),
		muted: hex('--muted-foreground'),
		border: hex('--border'),
		destructive: hex('--destructive'),
		chart: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => hex(`--parasol-chart-${n}`)),
	}
}

/** The sheet's buttons are heard until the next recording: Skip comes after the others are let go. */
let cardListener: Listener | null = null

async function nativeBackend(): Promise<Backend> {
	const { registerPlugin, Capacitor } = await import('@capacitor/core')
	const plugin = registerPlugin<NativeRecorder>('Recorder')
	let listeners: Listener[] = []
	const deaf = () => {
		for (const l of listeners) void l.remove()
		listeners = []
	}
	/** The finished recording as a file, with how to write its words and to clear it from the shell. */
	async function ended(done: Stopped): Promise<Done | null> {
		deaf()
		const path = done.path
		if (done.discarded || !path) return null
		const bytes = await (await fetch(Capacitor.convertFileSrc(path))).blob()
		const can = (await plugin.transcription({})).status
		// The shell heard the whole recording as it was made (with the screen locked too): its words are ready now.
		const heard = done.wordsComplete && done.words ? paragraphs(done.words) : []
		return {
			file: new File([bytes], `${recordingName()}.m4a`, { type: 'audio/mp4' }),
			...(heard.length && { words: heard }),
			// Otherwise the phone's own speech model reads the saved audio, downloaded the first time if it isn't there yet.
			...(!heard.length && can !== 'unavailable' && can !== 'unsupportedLanguage' && { transcribe: async () => (await plugin.transcribe({ path })).parts }),
			forget: () => void plugin.remove({ path }),
		}
	}
	return {
		async start(update, heard) {
			listeners = [
				await plugin.addListener('update', (now) => update(now.elapsed, now.level, now.state === 'paused')),
				await plugin.addListener('captions', (now) => heard.words(now.final, now.draft)),
				await plugin.addListener('speech', (now) => heard.speech(now.status, now.message)),
				await plugin.addListener('stopped', (done) => heard.stopped(() => ended(done))),
			]
			void cardListener?.remove()
			cardListener = await plugin.addListener('card', (pressed) => heard.card(pressed.action))
			try {
				await plugin.start({ colors: cardColors() })
			} catch (e) {
				deaf()
				throw e
			}
		},
		pause: () => void plugin.pause(),
		resume: () => void plugin.resume(),
		stop: async (keep) => ended(await plugin.stop({ keep })),
		card: (state) => void plugin.card({ state }),
	}
}

/** Shorter than this is a stray press on Record, as the shell's recorder has it. */
const MINIMUM_SECONDS = 1.5

function browserBackend(): Backend {
	let media: MediaRecorder | null = null
	let stream: MediaStream | null = null
	let audio: AudioContext | null = null
	let tick = 0
	let chunks: Blob[] = []
	// Seconds recorded before the last pause, and when the stretch now recording began.
	let before = 0
	let since = 0
	const elapsed = () => before + (media?.state === 'recording' ? (performance.now() - since) / 1000 : 0)
	const end = () => {
		clearInterval(tick)
		stream?.getTracks().forEach((t) => t.stop())
		void audio?.close()
		stream = audio = media = null
	}
	return {
		async start(update) {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true })
			const type = ['audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t))
			media = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32_000 } : undefined)
			chunks = []
			media.ondataavailable = (e) => e.data.size && chunks.push(e.data)
			audio = new AudioContext()
			const meter = audio.createAnalyser()
			meter.fftSize = 512
			audio.createMediaStreamSource(stream).connect(meter)
			const samples = new Float32Array(meter.fftSize)
			before = 0
			since = performance.now()
			media.start(1000)
			tick = window.setInterval(() => {
				meter.getFloatTimeDomainData(samples)
				let sum = 0
				for (const s of samples) sum += s * s
				// The same scale as the shell's meter: -60 dB (quiet) to 0 dB (loud) as 0 to 1.
				const db = 20 * Math.log10(Math.sqrt(sum / samples.length) || 1e-6)
				update(elapsed(), Math.max(0, Math.min(1, (db + 60) / 60)), media?.state === 'paused')
			}, 100)
		},
		pause() {
			if (media?.state !== 'recording') return
			before = elapsed()
			media.pause()
		},
		resume() {
			if (media?.state !== 'paused') return
			since = performance.now()
			media.resume()
		},
		stop(keep) {
			const recording = media
			if (!recording) return Promise.resolve(null)
			const seconds = elapsed()
			return new Promise((resolve) => {
				recording.onstop = () => {
					const type = recording.mimeType.split(';')[0] || 'audio/webm'
					end()
					resolve(keep && seconds >= MINIMUM_SECONDS && chunks.length ? { file: new File(chunks, `${recordingName()}.${type === 'audio/mp4' ? 'm4a' : 'weba'}`, { type }) } : null)
				}
				recording.stop()
			})
		},
	}
}

/** How many of the latest input levels the record screen draws. */
export const LEVELS = 48

class Recorder {
	/** idle, recording, paused, saving (the file is being kept) or transcribing. */
	state = $state<'idle' | 'recording' | 'paused' | 'saving' | 'transcribing'>('idle')
	elapsed = $state(0)
	/** The latest input levels, 0 to 1, oldest first. */
	levels = $state.raw<number[]>([])
	/** The words heard so far (paragraphs apart by a blank line), and the ones still changing. Only where the device writes them live. */
	words = $state('')
	draft = $state('')
	/** Whether this device can write the words; null until it says, and in a browser. */
	speech = $state<Speech | null>(null)
	/** Why the last recording didn't start or wasn't kept, to say once. */
	error = $state<string | null>(null)
	private backend: Backend | null = null
	private target: RecordingTarget | null = null
	private skipped = false

	/** Whether this device can record at all. */
	get available(): boolean {
		return isNativeApp() || (typeof MediaRecorder !== 'undefined' && !!globalThis.navigator?.mediaDevices?.getUserMedia)
	}

	/** Starts recording for `target`. Asks for the microphone the first time. */
	async begin(target: RecordingTarget): Promise<void> {
		if (this.state !== 'idle') return
		this.error = null
		this.elapsed = 0
		this.levels = []
		this.words = this.draft = ''
		this.speech = null
		this.target = target
		this.skipped = false
		this.state = 'recording'
		try {
			this.backend = isNativeApp() ? await nativeBackend() : browserBackend()
			await this.backend.start((elapsed, level, paused) => {
				if (this.state !== 'recording' && this.state !== 'paused') return
				this.elapsed = elapsed
				// A call or Siri pauses it from outside; the screen follows.
				this.state = paused ? 'paused' : 'recording'
				if (!paused) this.levels = [...this.levels.slice(-(LEVELS - 1)), level]
			}, {
				words: (settled, draft) => {
					this.words = settled
					this.draft = draft
				},
				speech: (status, message) => {
					this.speech = status
					if (status === 'failed') this.error = `The speech model couldn’t be downloaded, so this recording won’t have its words${message ? `: ${message}` : '.'}`
				},
				stopped: (done) => void this.keep(done),
				card: (action) => void (action === 'stop' ? this.finish() : action === 'discard' ? this.discard() : this.skip()),
			})
		} catch (e) {
			this.state = 'idle'
			const denied = (e as Error).name === 'NotAllowedError' || (e as Error).name === 'NotFoundError'
			// The phone app has no site settings: the microphone is turned on in the phone's own Settings.
			this.error = denied ? `Parasol Writer can’t use the microphone. ${isNativeApp() ? 'Turn it on in Settings > Parasol Writer > Microphone.' : 'Allow it in the browser’s site settings.'}` : (e as Error).message
		}
	}

	pause(): void {
		if (this.state !== 'recording') return
		this.state = 'paused'
		this.backend?.pause()
	}
	resume(): void {
		if (this.state !== 'paused') return
		this.state = 'recording'
		this.backend?.resume()
	}

	/** Ends the recording and puts it in the note, then its words when the device can hear them. */
	async finish(): Promise<void> {
		const backend = this.backend
		if (backend) await this.keep(() => backend.stop(true))
	}

	/** Keeps a recording that has ended: `ended` answers with it. */
	private async keep(ended: () => Promise<Done | null>): Promise<void> {
		if (this.state !== 'recording' && this.state !== 'paused') return
		const target = this.target
		if (!target) return
		this.state = 'saving'
		let done: Done | null = null
		try {
			done = await ended()
			if (!done) return void (this.error = 'That recording was too short or too quiet to keep.')
			const src = await target.save(done.file)
			target.insert(src, done.file.name)
			if (done.words?.length) {
				target.transcript(src, done.words)
			} else if (done.transcribe) {
				this.state = 'transcribing'
				// What was heard live stands in when the finished recording can't be read again.
				const live = () => paragraphs([this.words, this.draft].join(' '))
				const parts = await done.transcribe().catch((e: Error) => {
					const kept = live()
					this.error = kept.length ? null : `The recording is in your note, but its words couldn’t be written: ${e.message}`
					return kept
				})
				const out = parts.length ? parts : live()
				// Never silent: a recording that ends up with no words says so.
				if (!out.length && !this.error && !this.skipped) this.error = 'The recording is in your note, but no words were heard in it.'
				if (!this.skipped) target.transcript(src, out)
			}
		} catch (e) {
			this.error = (e as Error).message
		} finally {
			done?.forget?.()
			this.state = 'idle'
		}
	}

	/** Throws the recording away. */
	async discard(): Promise<void> {
		if (this.state !== 'recording' && this.state !== 'paused') return
		this.state = 'saving'
		await this.backend?.stop(false).catch((): null => null)
		this.state = 'idle'
	}

	/** Tells a shell that draws the record card itself where the recording is (panes/RecorderSheet). */
	card(state: string): void {
		this.backend?.card?.(state)
	}

	/** Stops waiting for the words: the recording is already in the note. */
	skip(): void {
		if (this.state !== 'transcribing') return
		this.skipped = true
		this.state = 'idle'
	}
}

export const recorder = new Recorder()
