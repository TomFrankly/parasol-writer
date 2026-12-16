/** The build's own env settings (see .env.example). */
interface ImportMetaEnv {
	/** An Unsplash Access Key: lists Unsplash in the picture pickers. */
	readonly VITE_UNSPLASH_ACCESS_KEY?: string
	/** The app's name on Unsplash, sent as utm_source in its links. Default: parasol_writer. */
	readonly VITE_UNSPLASH_APP_NAME?: string
}
