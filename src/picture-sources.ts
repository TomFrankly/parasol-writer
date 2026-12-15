/**
 * Where pictures come from in the picture pickers (Paper Background's More Backgrounds…): the Art
 * Institute of Chicago's public-domain paintings and Wikimedia Commons. Both answer the browser
 * directly (no relay) and serve their images with CORS, so a picked one can move in Paper Motion.
 */
import { setSources } from '@parasolui/sources'
import { chicago } from '@parasolui/sources/chicago'
import { commons } from '@parasolui/sources/commons'

setSources([chicago, commons])
