/**
 * @parasolui/views/core: the data model, queries, view configs and editing commands, as plain
 * TypeScript. No Svelte and nothing from the layouts, so a store, a CLI or a test can use it alone.
 */
export * from './model'
export * from './types'
export * from './kinds'
export * from './query'
export * from './subitems'
export * from './check'
export * from './sort-once'
export * from './view'
export * from './commands'
export * from './clipboard'
export * from './summary'
export * from './refs'
export * from './rich'
export * from './picture'
export * from './units'
export * from './view-query'
export * from './paged'
export * from './relative-dates'
export * from './date-groups'
export * from './remote-query'
export { hueOf } from './hue-of'
// For a source filling in parts: tells the views an array only grew (DataSource `loading`).
export { grown, isGrown } from './columns'
