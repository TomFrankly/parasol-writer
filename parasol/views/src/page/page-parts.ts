/**
 * An app's own parts of the views' row page (ViewHost's `pageParts`, drawn by ItemPage), for the
 * row open: what a page layout (page/layout.ts) adds. Each is for the row given; left out, the page
 * is as it always was.
 */
import type { Snippet } from 'svelte'
import type { Field } from '../core/model'

export type PageParts = {
	/** Under the title, above the properties: the layout's property groups. */
	top?: Snippet<[string]>
	/** The properties the Properties list shows, of those it would (less those in a group). */
	listed?: (id: string, fields: Field[]) => Field[]
	/** Whether the Properties list is on the page; false puts it elsewhere (the app's right pane). */
	propertiesHere?: (id: string) => boolean
	/** In place of the page's text under the properties (its tabs); handed the page's editor (`notes`) to place. */
	body?: Snippet<[string, Snippet]>
	/** Whether `body` flows on in the page's column (the Content tab) or fills the pane under it (a data view). */
	bodyFlows?: (id: string) => boolean
	/** A body that doesn't flow (a data view) spans the pane's width, at the pane's side room, not the text's (the page's Full width). */
	bodyWide?: (id: string) => boolean
	/** The app's own items in the page's … menu. */
	menu?: Snippet<[string]>
	/** In the page's top bar, after Close: where the page sits (the app's breadcrumbs, a sub-page's parents). */
	crumbs?: Snippet<[string]>
	/** In place of the page's top bar's controls (a mode's own bar: Customize layout's Cancel and Apply). Esc is then the bar's, not Close. */
	bar?: Snippet<[string]>
}
