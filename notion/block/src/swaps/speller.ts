/** Writer's spell check runs in a worker, which a block can't start: the browser's own checks spelling here. */
export const DICTIONARIES: never[] = []
export const speller = { on: false, dictionary: '', openSettings: null as (() => void) | null, custom: { current: [] as string[] }, listen: () => () => {}, add: () => {}, addAll: () => 0, remove: () => {}, ignore: () => {}, changed: () => {}, wrong: (): undefined => undefined, suggest: async (): Promise<string[]> => [] }
