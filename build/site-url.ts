import type { Plugin } from 'vite'

/**
 * The address the app is served from, with a trailing slash. Share cards (og:image, twitter:image)
 * need absolute URLs, so index.html writes `%SITE_URL%brand/og.png` and the build fills it in.
 * Set SITE_URL to build for another address (a fork, a preview); it defaults to the live site.
 */
export const SITE_URL = withSlash(process.env.SITE_URL || 'https://parasol-writer.thomasjfrank.com/')

function withSlash(url: string): string {
	return url.endsWith('/') ? url : `${url}/`
}

/** Fills `%SITE_URL%` in index.html. */
export function siteUrl(): Plugin {
	return {
		name: 'site-url',
		transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),
	}
}
