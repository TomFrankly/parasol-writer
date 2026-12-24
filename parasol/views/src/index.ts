/**
 * @parasolui/views: the views themselves. A page needs a source, a view config and the host:
 *
 *   import { ViewHost, MemorySource } from '@parasolui/views'
 *   import { makeView } from '@parasolui/views/core'
 *   <ViewHost {source} bind:view />
 *
 * plus `@import '@parasolui/views/styles/views.css';` in its stylesheet and VIEW_ICONS registered
 * with its icons. The headless parts are in @parasolui/views/core.
 *
 * Data that should outlive a reload: `const { source } = persistSource(new MemorySource(fields, seed),
 * { key, version, migrate?, only? })` (it returns the source with `restored` and `clear`, so take
 * `.source` for ViewHost) restores saved edits over the seed and saves each change (sources/persist).
 * With `only: ['caught']` it saves just those fields, laid over rows by id, also over rows fetched
 * later and loaded with `source.load(rows)`. Seed a first run only when nothing was saved:
 *   `if (!persisted.restored) seedCaught(persisted.source)`, so a reload never seeds over the saved
 *   rows. A row's page (a document, not a field) is its body:
 * `source.body(id)` / `source.setBody(id, doc)`, saved with the rows (ViewHost's row-page recipe).
 * A source whose `body` fetches something big as a page opens also answers `previewBody(id)` with
 * what it has without it: a card's or list row's Page content reads that (core/model DataSource).
 * To act on a change, `source.subscribe(({ changes }) => …)`: each RowChange names a row, its kind
 * (add, remove, update) and the fields whose values changed (core/model SourceChange).
 *
 * Sections and the address: give each section its own base (`#/pokedex`, `#/journal`) and a
 * ViewAddress (`new ViewAddress('#/journal', views)`), which puts the view (by its name,
 * `#/journal/table/j1`) and the open row in the address and follows Back, Forward and links. The app
 * picks the section from the hash itself: read it at start and on `hashchange`
 * (`addEventListener('hashchange', () => (section = location.hash.startsWith('#/journal') ? 'journal' : 'pokedex'))`).
 *
 * The app's actions on a view's selection: `host.selection().targets` (ViewHost, bind:this). One
 * action that writes several sources, as one undo step: `transactAll([a, b], label, () => …)`. A
 * write that follows a view's own edit (a Journal entry when Caught is ticked in the table), in the
 * same undo step: `followWrites(source, react, { fields, also })` (sources/together).
 *
 * The app's own kinds of property (a status stored as a choice, a rating as a number, a button):
 * `fieldKinds([...])` makes the registry, the source carries it (`new MemorySource(fields, rows,
 * { kinds })`) and a field names its kind (`Field.kind`). parts/field-kinds and core/kinds say what
 * a kind can do.
 *
 * Each layout's code, a row's page's editor (ProseMirror), the rich text field and the date panel
 * load the first time they're drawn, and the date panel's reader for typed phrases (chrono-node) as
 * it opens, so a page that shows a table pays for the table. ViewHost's menus, dialogs, toolbar
 * panels and row pages come later too: fetched while the browser is idle once the rows have drawn,
 * or at once when asked for first, with a placeholder of their size meanwhile (and, if they don't
 * load, a message with Try again, or Reload when a new deploy removed the file). ViewHost's
 * `preload` prop chooses what it fetches ahead of use (`'use'` for none but the view's own layout,
 * or a list of parts); `loadAll()` fetches everything up front (tests do). The loaded
 * code is shared module state: on a server (SSR) it's loaded once per process, not per request,
 * which is fine since it holds code, not data.
 */
export { default as ViewHost, type OpenedRow } from './ViewHost.svelte'
export type { Preload, PreloadPart } from './host-later'
export { default as ViewBody } from './ViewBody.svelte'
export { default as PageShell } from './page/PageShell.svelte'
export { default as PageTitleField } from './page/PageTitleField.svelte'
export { default as PageFold } from './page/PageFold.svelte'
export { pageEditor } from './page/page-editor'
// The kit's `@parasolui/ui/lazy`, here too for the apps that took it from the views.
export { lazy, whenIdle, RELOAD_SAYS, openLater, type Lazy, type LazyOptions, type OpenLaterOptions } from '@parasolui/ui/lazy'
export { default as LoadMore } from './parts/LoadMore.svelte'
export { default as SortOnceItems } from './parts/SortOnceItems.svelte'
export { default as SortOnceDialog } from './SortOnceDialog.svelte'
export { default as NewGroup } from './parts/NewGroup.svelte'
export { keepInPlace, type KeepInPlace } from './parts/anchor'
export { dropSpot, ROW_DROP, type Flow } from './parts/item-drag'
export { subgroupRows, subgroupArrow } from './board/subgroups'
export type { PageEditorOptions, PageWriting } from './page/writing'
export { default as HeadingPathBar } from './page/HeadingPathBar.svelte'
export { default as PageOutline } from './page/PageOutline.svelte'
export { sendPageCommand, pageElement, PAGE_COMMAND, type PageCommand, type PageCommandDetail } from './page/page-command'
export { default as ItemDialog } from './ItemDialog.svelte'
export { default as CellValue } from './parts/CellValue.svelte'
export { fieldIcon } from './parts/field-ui'
export { fieldKinds, kindOf, type FieldCellProps, type FieldEditorMove, type FieldEditorProps, type FieldKind } from './parts/field-kinds'
export { addChoices, type AddChoice } from './parts/field-ui'
export { default as DetailValue } from './parts/DetailValue.svelte'
export { details, detail, hueOf, keyLabel, type Detail, type DetailProperty, type DetailTag } from './parts/details'
export { ViewModel, type Arrow, type CardCover, type DeleteWords, type FillStretch, type RowDrop, type OpenAs, type Panel as ViewPanel, type SettingsPage as ViewSettingsPage, type FieldMenuItem, type FormulaEditorFor, type MenuAt, type RowMenuFor, type ScopeChip, type SortOnceScope, type ViewSelection } from './view-model.svelte'
export type { ViewNouns } from './core/view'
export { RowAddress, ViewAddress, type AddressHistory, type AddressedViews } from './address.svelte'
export { Selection } from './selection.svelte'
export { MemorySource, type MemoryRow, type MemorySourceOptions, type TrashItem } from './sources/memory.svelte'
export type { SavedSettings, SkipSetting } from './sources/field-settings'
export { persistSource, type PersistOptions, type PersistedSource, type SavedChange, type SavedSource, type SourceStore, type StorageLike, type Unreadable } from './sources/persist.svelte'
export { syncWrites, cellKey, type SyncWritesOptions } from './sources/sync.svelte'
export { CalculatedSource } from './sources/calculated.svelte'
export { PagedSource, PAGED_OFF, isPaged, type PageFetcher, type PagedSourceOptions, type PagedInitial } from './sources/paged.svelte'
export { QuerySource, type QueryTransport, type QuerySourceOptions, type OutsideChange, type RowCache } from './sources/query.svelte'
export { transactAll, followWrites, type Written, type FollowOptions } from './sources/together'
export type { SavedViews, SavedViewItem } from './saved-views'
export { deleteView } from './delete-view.svelte'
export type { ViewMenuItem, ViewMore } from './toolbar/more-items'
// The toolbar's Sort panel on its own, for an app's list that isn't a view (a notes list's sort).
export { default as SortPanel } from './toolbar/SortPanel.svelte'
// Switches a view's layout as Layout settings does (each layout keeps its own setup), for an app's own switcher.
export { switchKind } from './toolbar/switch-kind'
export { persistedViews, type PersistedViews, type PersistedViewsOptions, type ViewStore } from './persisted-views.svelte'
export { draftOf, sameDraft, applyDraft, savedCopy, type ViewDraft } from './view-draft'
export { LAYOUTS, layoutOf, loadLayouts, type Layout } from './layouts'
export { loadAll } from './load-all'
// A row's page, for an app that opens on one and fetches it as it starts.
export { rowPages } from './host-later'
export { newViewName, copyAs } from './view-names'
export { VIEW_TYPE, makeViewClip, encodeViewClip, decodeViewClip, readViewClip, viewClipHtml, viewClipLabel, pastedView, copyViewClip, type ViewClip } from './view-clipboard'
export { VIEW_ICONS } from './icons'
export { quiet, quietIcon } from './parts/button-looks'
export { RowWindow, type Span } from '@parasolui/ui/list'
export { asHue, choiceHue, isHue } from './hue'
export type { Hue } from '@parasolui/tokens/hues'
// Page layouts (Notion's Customize layout): tabs, property groups and where the properties list goes.
export * from './page/layout'
export { TabView, keptView, firstTabView, type TabViewOptions } from './page/tab-view.svelte'
export type { PageParts } from './page/page-parts'
export { default as PageTabs } from './page/PageTabs.svelte'
export { default as PageTabsBody } from './page/PageTabsBody.svelte'
export { default as RelationTab } from './page/RelationTab.svelte'
export { default as PageProperties } from './page/PageProperties.svelte'
export { default as LayoutBar } from './page/LayoutBar.svelte'
export { default as LayoutTabsBar } from './page/LayoutTabsBar.svelte'
export { default as LayoutProperties } from './page/LayoutProperties.svelte'
export { PropertyDrag, dropOf } from './page/layout-drag.svelte'
