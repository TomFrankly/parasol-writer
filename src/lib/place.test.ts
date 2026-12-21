import { afterEach, describe, expect, it, vi } from 'vitest'
import { keptHere, onDevice, thisPlace } from './place'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'

/** The phone app's shell, on a device with this user agent. */
function app(userAgent: string, maxTouchPoints = 5) {
	vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
	vi.stubGlobal('navigator', { userAgent, maxTouchPoints })
}

describe('where notes are kept, in words', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('is this browser in a browser, an iPhone’s too', () => {
		vi.stubGlobal('navigator', { userAgent: IPHONE, maxTouchPoints: 5 })
		expect(onDevice()).toBe(false)
		expect(thisPlace()).toBe('this browser')
		expect(keptHere()).toBe('in this browser')
		expect(keptHere(true)).toBe('in This Browser')
	})

	it('is this iPhone in the phone app', () => {
		app(IPHONE)
		expect(onDevice()).toBe(true)
		expect(thisPlace()).toBe('this iPhone')
		expect(keptHere()).toBe('on this iPhone')
		expect(keptHere(true)).toBe('on This iPhone')
	})

	it('is this iPad on an iPad, which may say it is a Mac', () => {
		app(IPAD_AS_MAC)
		expect(keptHere()).toBe('on this iPad')
	})

	it('is this device when the app can’t tell which', () => {
		app('Mozilla/5.0 (Linux; Android 15)', 5)
		expect(keptHere()).toBe('on this device')
		expect(keptHere(true)).toBe('on This Device')
	})
})
