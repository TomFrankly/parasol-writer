/** What sync's state is called, in Settings and by the workspace switcher. */
import type { SyncStatus } from './engine'

export type SyncWords = { title: string; text?: string; icon: 'lucide:cloud' | 'lucide:cloud-check' | 'lucide:cloud-off' | 'lucide:cloud-upload' | 'lucide:cloud-exclamation-point' }

export function syncText(s: SyncStatus): SyncWords {
	const left = s.waiting === 1 ? '1 change' : `${s.waiting} changes`
	switch (s.state) {
		case 'on':
			return s.waiting ? { title: 'Syncing', text: `${left} left to upload.`, icon: 'lucide:cloud-upload' } : { title: 'Synced', icon: 'lucide:cloud-check' }
		case 'syncing':
			return { title: 'Syncing', text: s.waiting ? `${left} left to upload.` : 'Getting changes from your other devices.', icon: 'lucide:cloud-upload' }
		case 'offline':
			return { title: 'Offline', text: s.waiting ? `${left} will sync when you’re back online.` : 'Changes you make are kept here, and sync when you’re back online.', icon: 'lucide:cloud-off' }
		case 'signin':
			return { title: 'Signed out', text: 'Sign in to your private copy again to go on syncing.', icon: 'lucide:cloud-exclamation-point' }
		case 'gone':
			return { title: 'Not on your account', text: 'This workspace was deleted from your account. Turn sync off and on again to put it back.', icon: 'lucide:cloud-exclamation-point' }
		case 'limit':
			return { title: 'Paused', text: s.message ?? undefined, icon: 'lucide:cloud-exclamation-point' }
		case 'older':
			return { title: 'Update needed', text: s.message ?? undefined, icon: 'lucide:cloud-exclamation-point' }
		case 'failed':
			return { title: 'Not synced', text: s.message ?? undefined, icon: 'lucide:cloud-exclamation-point' }
		default:
			return { title: 'Sync is off', icon: 'lucide:cloud' }
	}
}
/** Something only the person can put right. */
export const needsYou = (s: SyncStatus) => s.state === 'signin' || s.state === 'gone' || s.state === 'older'
