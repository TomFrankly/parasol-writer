/** No backups to a folder: the notes are in Notion. */
export const backups = { can: false, folder: null as string | null, access: 'none', saved: [] as unknown[], last: 0, error: null as string | null, busy: false, start: () => {}, refresh: async () => {} }
