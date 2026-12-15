/**
 * Markup mode (dev builds only): a toolbar over the app for changing its words in place, reading
 * and changing the hidden ones (tooltips, labels), trying styles and pinning notes, then copying
 * it all as one note for Claude. Put `<MarkupMode />` at the app's root; `markup()`'s Vite plugin (`@parasolui/markup/vite`)
 * serves the source search it uses (`/__markup/find`).
 */
export { default as MarkupMode } from './MarkupMode.svelte';

/**
 * Puts markup's toolbar over the page without MarkupMode (an app with its own way in), loading its
 * code first; resolves to a function that takes it off again.
 */
export const mountMarkup = (options?: import('./state.svelte').MarkupOptions): Promise<() => void> => import('./mount').then((m) => m.mountMarkup(options));
export {
	markup,
	markupConfig,
	configureMarkup,
	setMarkup,
	saveMarkup,
	pickNote,
	followMarkup,
	sendSettings,
	withoutMark,
	COPY_ATTR,
	type Mark,
	type MarkKind,
	type MarkupOptions,
	type StyleChange,
	type Tool,
	type SentMark,
	type AgentState,
	type MarkupSend,
	type SendNote,
	type SendOption,
	type SendResult,
	type SendSettings as SendSettingValues
} from './state.svelte';
export { sendMarks, notePayload, titleOf, followAgent, checkAgent, clearSent, waiting, STATE_LABEL } from './send.svelte';
export { getShot } from './shots';
export { pickOf, chainLabel, componentName, selectorOf, type Pick } from './pick';
export { snapshot, snapshotOf, cropOf, blobToDataUrl } from './snapshot';
/** Send's settings as a form, for an app's own page. */
export { default as MarkupSendSettings } from './SendSettings.svelte';
export { report, summary } from './report';
export { sourceOf, shortPath, describe, type Source } from './source';
