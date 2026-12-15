import { createToaster } from '@parasolui/ui/toast'

/** The app's one toaster: import it anywhere to show a toast. App.svelte draws it in the shell's overlay. */
export const toaster = createToaster()
