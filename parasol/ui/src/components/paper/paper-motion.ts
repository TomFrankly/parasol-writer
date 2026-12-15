/**
 * The breathing painting: a WebGL layer PaperDesk draws over its picture when `motion` is on.
 * A fragment shader samples the picture through a slow fBm-noise warp (a few px) and adds a soft
 * radial vignette. Ported from Bifocal's paper mode.
 *
 * It runs behind a writing surface, so it stays cheap: frames are capped (`fpsCap`, 30) by gating
 * requestAnimationFrame on time, the canvas is drawn at `dprScale` × devicePixelRatio, and the
 * loop stops while the tab is hidden or the desk is off screen. While the person types (a key or
 * an input in the document, until `TYPING_PAUSE_MS` after the last) it draws at `TYPING_FPS` at
 * most, so the frames that show the typed text don't wait on it. The canvas's size is
 * read when it changes (ResizeObserver), never in the frame, so a frame doesn't force layout. Under reduced motion (the OS
 * setting or the app's `setMotion('reduced')`) it draws one still frame and stops. Context loss
 * stops it until the context comes back. Without WebGL `createPaperMotion` returns null and the
 * desk shows its plain picture.
 *
 * The picture is fitted like CSS `background-size: cover; background-position: center`
 * (`coverScale`), so turning motion on or off never moves it.
 */
import { motionReduced } from '../../motion/reduced'

/** How the painting moves. Every field has a default in PAPER_MOTION_DEFAULTS. */
export type PaperMotionSettings = {
	/** How much of the warp shows, 0–1. */
	intensity: number
	/** How fast the warp drifts, 0–2. */
	speed: number
	/** The warp's reach in CSS px (scaled by the desk's shorter side). */
	displacementPx: number
	/** The noise's scale across the desk: higher is a finer, busier warp. */
	noiseScale: number
	/** How much the corners darken, 0–0.8. */
	vignette: number
	/** Frames per second at most, 12–60. */
	fpsCap: number
	/** The canvas's resolution as a share of devicePixelRatio, 0.35–1. */
	dprScale: number
}

export const PAPER_MOTION_DEFAULTS: Readonly<PaperMotionSettings> = Object.freeze({
	intensity: 0.6,
	speed: 0.55,
	displacementPx: 3.2,
	noiseScale: 1.6,
	vignette: 0.12,
	fpsCap: 30,
	dprScale: 0.75,
})

const LIMITS: Record<keyof PaperMotionSettings, [number, number]> = {
	intensity: [0, 1],
	speed: [0, 2],
	displacementPx: [0, 24],
	noiseScale: [0.1, 8],
	vignette: [0, 0.8],
	fpsCap: [12, 60],
	dprScale: [0.35, 1],
}

/** Settings with defaults filled in and every number held to its range. */
export function paperMotionSettings(partial?: Partial<PaperMotionSettings> | null): PaperMotionSettings {
	const out = { ...PAPER_MOTION_DEFAULTS }
	for (const key of Object.keys(LIMITS) as (keyof PaperMotionSettings)[]) {
		const v = partial?.[key]
		if (typeof v !== 'number' || !Number.isFinite(v)) continue
		const [min, max] = LIMITS[key]
		out[key] = Math.min(max, Math.max(min, v))
	}
	out.fpsCap = Math.round(out.fpsCap)
	return out
}

/**
 * The share of the picture that shows on each axis when it covers a box, centred (CSS
 * `background-size: cover`). One axis is 1 (the whole picture); the other is under 1 (cropped).
 * The shader maps the box's 0–1 coordinates onto the picture with `(uv - 0.5) * scale + 0.5`.
 */
export function coverScale(boxWidth: number, boxHeight: number, imageWidth: number, imageHeight: number): [number, number] {
	const box = Math.max(1, boxWidth) / Math.max(1, boxHeight)
	const image = Math.max(1, imageWidth) / Math.max(1, imageHeight)
	return box > image ? [1, image / box] : [box / image, 1]
}

/**
 * The texture's size for a picture that covers a box of `boxWidth`×`boxHeight` pixels: no bigger
 * than it shows there. A 1920 px painting behind a canvas drawn at 0.75× is uploaded at
 * the canvas's size, not its own; never larger than the picture.
 */
export function textureSize(boxWidth: number, boxHeight: number, imageWidth: number, imageHeight: number): [number, number] {
	const k = Math.min(1, Math.max(boxWidth / Math.max(1, imageWidth), boxHeight / Math.max(1, imageHeight)))
	return [Math.max(1, Math.round(imageWidth * k)), Math.max(1, Math.round(imageHeight * k))]
}

/** Frames per second at most while the person is typing. */
export const TYPING_FPS = 10
/** How long after the last key the loop goes back to `fpsCap` (ms). */
export const TYPING_PAUSE_MS = 1500

/** How much bigger the canvas may grow than the texture was made for before it's made again. */
const REUPLOAD = 1.25

/** The warp's reach in UV units: px over the shorter side, boosted ×4 so it shows on large screens. */
export function displacementUv(px: number, width: number, height: number): number {
	return (px / Math.max(1, Math.min(width, height))) * 4
}

const VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
	v_uv = (a_position + 1.0) * 0.5;
	gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec2 u_cover;
uniform float u_time;
uniform float u_intensity;
uniform float u_displacement;
uniform float u_noise_scale;
uniform float u_vignette;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 34.345);
	return fract(p.x * p.y);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	float a = hash(i);
	float b = hash(i + vec2(1.0, 0.0));
	float c = hash(i + vec2(0.0, 1.0));
	float d = hash(i + vec2(1.0, 1.0));
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
	float value = 0.0;
	float amplitude = 0.5;
	for (int i = 0; i < 3; i++) {
		value += amplitude * noise(p);
		p *= 2.03;
		amplitude *= 0.5;
	}
	return value;
}

void main() {
	float t = u_time;
	vec2 uv = v_uv;
	vec2 baseUv = (uv - 0.5) * u_cover + 0.5;
	vec2 noiseUv = uv * u_noise_scale;
	float nx = fbm(noiseUv + vec2(t * 0.18, t * 0.09));
	float ny = fbm(noiseUv + vec2(-t * 0.14, t * 0.11) + vec2(19.3, 7.7));
	vec2 disp = (vec2(nx, ny) - 0.5) * u_displacement * u_intensity;
	vec4 color = texture2D(u_texture, clamp(baseUv + disp, vec2(0.0), vec2(1.0)));

	if (u_vignette > 0.0) {
		vec2 centered = uv - 0.5;
		float radius = length(centered * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0));
		color.rgb *= 1.0 - smoothstep(0.35, 0.95, radius) * u_vignette;
	}
	gl_FragColor = vec4(color.rgb, 1.0);
}
`

type GL = WebGLRenderingContext | WebGL2RenderingContext
type Program = {
	program: WebGLProgram
	buffer: WebGLBuffer
	position: number
	u: Record<'texture' | 'resolution' | 'cover' | 'time' | 'intensity' | 'displacement' | 'noiseScale' | 'vignette', WebGLUniformLocation | null>
}

const CONTEXT: WebGLContextAttributes = {
	alpha: false,
	antialias: false,
	depth: false,
	stencil: false,
	preserveDrawingBuffer: false,
	powerPreference: 'low-power',
}

let supported: boolean | null = null

/** WebGL can be had here (checked once). False in jsdom and where it's turned off. */
export function paperMotionSupported(): boolean {
	if (supported !== null) return supported
	try {
		const probe = document.createElement('canvas')
		const gl = (probe.getContext('webgl2') ?? probe.getContext('webgl')) as GL | null
		supported = !!gl
		gl?.getExtension('WEBGL_lose_context')?.loseContext()
	} catch {
		supported = false
	}
	return supported
}

/** Clears the cached check, for tests. */
export function resetPaperMotionSupport(): void {
	supported = null
}

function compile(gl: GL, type: number, source: string): WebGLShader | null {
	const shader = gl.createShader(type)
	if (!shader) return null
	gl.shaderSource(shader, source)
	gl.compileShader(shader)
	if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
	gl.deleteShader(shader)
	return null
}

function build(gl: GL): Program | null {
	const vs = compile(gl, gl.VERTEX_SHADER, VERTEX)
	const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
	const program = vs && fs ? gl.createProgram() : null
	if (!program || !vs || !fs) return null
	gl.attachShader(program, vs)
	gl.attachShader(program, fs)
	gl.linkProgram(program)
	gl.deleteShader(vs)
	gl.deleteShader(fs)
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		gl.deleteProgram(program)
		return null
	}
	const buffer = gl.createBuffer()
	if (!buffer) return null
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
	const at = (name: string) => gl.getUniformLocation(program, name)
	return {
		program,
		buffer,
		position: gl.getAttribLocation(program, 'a_position'),
		u: {
			texture: at('u_texture'),
			resolution: at('u_resolution'),
			cover: at('u_cover'),
			time: at('u_time'),
			intensity: at('u_intensity'),
			displacement: at('u_displacement'),
			noiseScale: at('u_noise_scale'),
			vignette: at('u_vignette'),
		},
	}
}

/** A running overlay on one canvas. */
export type PaperMotion = {
	/** Draws this picture (already loaded, or loading now); null clears it. */
	setImage(image: HTMLImageElement | null): void
	setSettings(settings: Partial<PaperMotionSettings> | null | undefined): void
	/** Stops the loop, drops the GL context and every listener. */
	destroy(): void
}

/**
 * Starts the overlay on `canvas`, sized to the canvas's own box. `onready(true)` fires once a frame
 * of the current picture is on the canvas (show it then), `onready(false)` when it no longer is.
 * Returns null without WebGL.
 */
export function createPaperMotion(
	canvas: HTMLCanvasElement,
	options: { settings?: Partial<PaperMotionSettings> | null; onready?: (ready: boolean) => void } = {},
): PaperMotion | null {
	let gl = (canvas.getContext('webgl2', CONTEXT) ?? canvas.getContext('webgl', CONTEXT)) as GL | null
	if (!gl) return null
	let prog = build(gl)
	if (!prog) return null

	let settings = paperMotionSettings(options.settings)
	let image: HTMLImageElement | null = null
	let texture: WebGLTexture | null = null
	let uploaded: HTMLImageElement | null = null
	/** The size the texture was uploaded at. */
	let uploadedSize: [number, number] = [0, 0]
	let ready = false
	let raf: number | null = null
	let last = 0
	let onScreen = true
	let lost = false
	let destroyed = false
	const start = performance.now()
	const view = canvas.ownerDocument.defaultView ?? window
	const doc = canvas.ownerDocument

	/** Until when the person counts as typing (performance.now() time). */
	let typingUntil = 0
	/** The canvas's CSS size, kept by the ResizeObserver; null until it first reports (then read from the canvas). */
	let box: [number, number] | null = null
	const boxSize = (): [number, number] => box ?? [canvas.clientWidth, canvas.clientHeight]

	const setReady = (r: boolean) => {
		if (r === ready) return
		ready = r
		options.onready?.(r)
	}

	function resize(): void {
		const scale = settings.dprScale * Math.max(1, Math.min(2, view.devicePixelRatio || 1))
		const [cw, ch] = boxSize()
		const w = Math.max(1, Math.round(cw * scale))
		const h = Math.max(1, Math.round(ch * scale))
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w
			canvas.height = h
		}
	}

	function upload(): boolean {
		if (!gl || !image || !image.complete || !image.naturalWidth) return false
		const [tw, th] = textureSize(canvas.width, canvas.height, image.naturalWidth, image.naturalHeight)
		if (uploaded === image && texture && tw <= uploadedSize[0] * REUPLOAD && th <= uploadedSize[1] * REUPLOAD) return true
		texture ??= gl.createTexture()
		if (!texture) return false
		gl.bindTexture(gl.TEXTURE_2D, texture)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
		// Drawn down to the size it shows at first: a few MB of GPU memory, not ten.
		const small = tw < image.naturalWidth ? doc.createElement('canvas') : null
		const ctx = small?.getContext('2d') as CanvasRenderingContext2D | null | undefined
		if (small && ctx && typeof ctx.drawImage === 'function') {
			small.width = tw
			small.height = th
			ctx.drawImage(image, 0, 0, tw, th)
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, small)
			small.width = small.height = 0
			uploadedSize = [tw, th]
		} else {
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
			uploadedSize = [image.naturalWidth, image.naturalHeight]
		}
		uploaded = image
		return true
	}

	function draw(now: number): void {
		if (!gl || !prog || lost || !image) return
		resize()
		if (!upload()) return
		const { width, height } = canvas
		const [cw, ch] = boxSize()
		// The cover fit uses the box's CSS size, as the plain layer's `background-size: cover` does.
		const [sx, sy] = coverScale(cw || width, ch || height, image.naturalWidth, image.naturalHeight)
		gl.viewport(0, 0, width, height)
		gl.useProgram(prog.program)
		gl.bindBuffer(gl.ARRAY_BUFFER, prog.buffer)
		gl.enableVertexAttribArray(prog.position)
		gl.vertexAttribPointer(prog.position, 2, gl.FLOAT, false, 0, 0)
		gl.activeTexture(gl.TEXTURE0)
		gl.bindTexture(gl.TEXTURE_2D, texture)
		const { u } = prog
		gl.uniform1i(u.texture, 0)
		gl.uniform2f(u.resolution, width, height)
		gl.uniform2f(u.cover, sx, sy)
		gl.uniform1f(u.time, ((now - start) / 1000) * settings.speed)
		gl.uniform1f(u.intensity, settings.intensity)
		gl.uniform1f(u.displacement, displacementUv(settings.displacementPx, cw || width, ch || height))
		gl.uniform1f(u.noiseScale, settings.noiseScale)
		gl.uniform1f(u.vignette, settings.vignette)
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
		setReady(true)
	}

	function stop(): void {
		if (raf !== null) view.cancelAnimationFrame(raf)
		raf = null
	}

	/** Runs the loop when everything allows it; one still frame under reduced motion. */
	function run(): void {
		stop()
		if (destroyed || lost || !image) return
		if (motionReduced(doc)) {
			raf = view.requestAnimationFrame(() => {
				raf = null
				draw(start)
			})
			return
		}
		if (doc.hidden || !onScreen) return
		last = 0
		const frame = (now: number) => {
			raf = view.requestAnimationFrame(frame)
			const fps = now < typingUntil ? Math.min(settings.fpsCap, TYPING_FPS) : settings.fpsCap
			if (last && now - last < 1000 / fps - 1) return
			last = now
			draw(now)
		}
		raf = view.requestAnimationFrame(frame)
	}

	const onVisibility = () => (doc.hidden ? stop() : run())
	doc.addEventListener('visibilitychange', onVisibility)

	const intersection =
		typeof IntersectionObserver === 'function'
			? new IntersectionObserver((entries) => {
					onScreen = entries.some((e) => e.isIntersecting)
					if (onScreen) run()
					else stop()
				})
			: null
	intersection?.observe(canvas)

	// Typing slows the loop; it goes back to full speed a moment after the last key.
	const onTyping = () => (typingUntil = performance.now() + TYPING_PAUSE_MS)
	doc.addEventListener('keydown', onTyping, { capture: true, passive: true })
	doc.addEventListener('beforeinput', onTyping, { capture: true, passive: true })

	// The size is kept here, not read in each frame. Under reduced motion the loop is idle, so a
	// resize needs its own still frame.
	const sizer =
		typeof ResizeObserver === 'function'
			? new ResizeObserver((entries) => {
					const r = entries.at(-1)?.contentRect
					if (r) box = [r.width, r.height]
					if (motionReduced(doc) && image) run()
				})
			: null
	sizer?.observe(canvas)

	const onLost = (e: Event) => {
		e.preventDefault()
		lost = true
		stop()
		texture = null
		uploaded = null
		prog = null
		setReady(false)
	}
	const onRestored = () => {
		lost = false
		prog = gl ? build(gl) : null
		if (prog) run()
	}
	canvas.addEventListener('webglcontextlost', onLost)
	canvas.addEventListener('webglcontextrestored', onRestored)

	return {
		setImage(next) {
			if (next === image) return
			image = next
			setReady(false)
			if (!next) return stop()
			if (next.complete && next.naturalWidth) run()
			else next.addEventListener('load', () => image === next && run(), { once: true })
		},
		setSettings(next) {
			settings = paperMotionSettings(next)
			run()
		},
		destroy() {
			destroyed = true
			stop()
			doc.removeEventListener('visibilitychange', onVisibility)
			doc.removeEventListener('keydown', onTyping, { capture: true })
			doc.removeEventListener('beforeinput', onTyping, { capture: true })
			intersection?.disconnect()
			sizer?.disconnect()
			canvas.removeEventListener('webglcontextlost', onLost)
			canvas.removeEventListener('webglcontextrestored', onRestored)
			if (gl && !lost) {
				if (texture) gl.deleteTexture(texture)
				if (prog) {
					gl.deleteBuffer(prog.buffer)
					gl.deleteProgram(prog.program)
				}
				gl.getExtension('WEBGL_lose_context')?.loseContext()
			}
			gl = null
			prog = null
			texture = null
			image = null
		},
	}
}
