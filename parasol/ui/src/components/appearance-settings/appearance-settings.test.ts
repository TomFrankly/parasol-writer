// AppearanceSettings: a one-row section named like its row has no heading.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import AppearanceSettings from './appearance-settings.svelte'
import { createTheme } from '../../theme.svelte'
import { createLook } from '../../look.svelte'

afterEach(() => cleanup())

describe('AppearanceSettings', () => {
	it('says Theme and Look once each, as rows, not as a heading over a row of the same name', () => {
		const theme = createTheme({ key: 'test:appearance-theme' })
		const look = createLook({ key: 'test:appearance-look' })
		render(AppearanceSettings, { theme, look, oncustomize: () => {}, collapse: 'rail' })
		const headings = screen.queryAllByRole('heading').map((h) => h.textContent)
		expect(headings).toEqual(['Sidebar'])
		expect(screen.getAllByText('Theme')).toHaveLength(1)
		expect(screen.getAllByText('Look')).toHaveLength(1)
	})
})
