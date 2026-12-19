/**
 * Where pictures come from in the picture pickers (Paper Background's): Wikimedia Commons, and
 * Unsplash when the build has an Unsplash Access Key (VITE_UNSPLASH_ACCESS_KEY, see .env.example).
 * Commons answers the browser directly (no relay) and serves its images with CORS, so a picked one
 * can move in Paper Motion. Unsplash uses the app's one key, kept in memory for the source host (no
 * one is asked for their own), and follows its terms: photos are shown from Unsplash's addresses,
 * a pick is reported to Unsplash, and each card credits the photographer and Unsplash.
 */
import { memoryKeyStore, setSourceHost } from '@parasolui/sources'
import { pictureSourcesFor } from './lib/picture-source-list'
import { startPaperUploads } from './lib/paper-uploads'
import { applySources } from './lib/sources/apply'
import { sourceSettings } from './lib/sources/settings.svelte'

const { sources, unsplashKey } = pictureSourcesFor(import.meta.env)
if (unsplashKey) setSourceHost({ keys: memoryKeyStore({ unsplash: unsplashKey }) })

/** Sets the icon and picture pickers' sources from the workspace's settings (Settings › Sources): at the start, and after a change there. */
export const refreshSources = () => applySources(sourceSettings.current, sources)
refreshSources()

// Uploaded Paper Backgrounds, kept on the device.
void startPaperUploads()
