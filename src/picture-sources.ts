/**
 * Where pictures come from in the picture pickers (Paper Background's): Wikimedia Commons. It
 * answers the browser directly (no relay) and serves its images with CORS, so a picked one can
 * move in Paper Motion.
 */
import { setSources } from '@parasolui/sources'
import { commons } from '@parasolui/sources/commons'
import { startPaperUploads } from './lib/paper-uploads'

setSources([commons])

// Uploaded Paper Backgrounds, kept on the device.
void startPaperUploads()
