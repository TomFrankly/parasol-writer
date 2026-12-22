/** No offline copy: a block's page can't have a service worker. */
export const offline = { updateReady: false, installable: false, start: () => () => {}, update: async () => {}, install: async () => {} }
