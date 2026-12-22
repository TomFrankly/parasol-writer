/** Writer's commands without those a block in Notion can't do. */
import { ActionRegistry as Registry } from '@parasolui/ui/actions'

export * from '@parasolui/ui/actions'
const OUT = /^(workspace\..*|folder\.(open|private)|app\.(install|update)|note\.(snapshot|import|exportAll)|page\.exportAll|mode\.plain)$/
export class ActionRegistry extends Registry {
	override register(...actions: Parameters<Registry['register']>) {
		return super.register(...actions.filter((a) => !OUT.test(a.id)))
	}
}
