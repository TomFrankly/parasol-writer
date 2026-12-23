import type { QueryRequest } from './remote-query'

/** How many of a group's rows `perGroup` asks for. A group is named by people's text, so "constructor" is a key like any other. */
export const groupLimit = (per: NonNullable<QueryRequest['perGroup']>, key: string): number => (per.limits && Object.hasOwn(per.limits, key) ? per.limits[key] : per.limit)
