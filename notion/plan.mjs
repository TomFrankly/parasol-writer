/**
 * What a deploy uses, makes and binds, worked out from the databases there are. It changes nothing:
 * deploy.mjs does what it says. `layout` is block/src/layout.ts's.
 */
export const PREFERENCES = { name: { name: 'Name', type: 'title' }, value: { name: 'Value', type: 'rich_text' } }

const NAMES = { tags: ['Tags', 'Tag'], folders: ['Folder', 'Folders', 'Notebook'], parent: ['Parent', 'Parent Folder', 'Parent Tag', 'Parent item'], archived: ['Archived', 'Archive'] }
const KIND = { select: 'Select', multi_select: 'Multi-select', relation: 'Relation', status: 'Status', rich_text: 'Text' }
const kind = (type) => KIND[type] ?? type
const bare = (id) => id?.replaceAll('-', '')
const no = (message) => {
	throw new Error(message)
}

/** @param read answers a data source's `{ id, title, properties }` */
export function plan(asked, read) {
	const says = []
	const make = []
	const notes = asked.notes ? read(asked.notes) : null
	const props = notes?.properties ?? {}
	const targetOf = (p) => (p?.type === 'relation' ? p.relation.data_source_id : null)
	const pick = (from, names, types) => Object.values(from).find((p) => types.includes(p.type) && names.some((n) => n.toLowerCase() === p.name.toLowerCase()))
	const named = (from, name, types, option, where) => {
		const p = from[name] ?? no(`Your ${where} database has no property named ${name} (${option}).`)
		return types.includes(p.type) ? p : no(`${name} is a ${kind(p.type)} property. ${option} needs ${types.map(kind).join(' or ')}.`)
	}

	/** One of the two: where its pages are ('select', 'new' or a data source's id), and the notes' property. */
	function side(what, choice, name, options) {
		const flag = `--${what}-property`
		const types = !choice ? [options, 'relation'] : ['relation']
		const given = name && props[name] ? named(props, name, types, flag, 'notes') : null
		if (!notes || (choice === 'new' && !given)) {
			const taken = props[name ?? NAMES[what][0]]
			if (taken) no(`Your notes database already has a ${kind(taken.type)} property named ${taken.name}. Rename it, or give the new one another name with ${flag}.`)
			return { at: choice ?? 'select', property: null, name: name ?? NAMES[what][0] }
		}
		const fits = (p) => !choice || bare(targetOf(p)) === bare(choice)
		const property = given ?? (choice ? Object.values(props).find((p) => p.type === 'relation' && fits(p) && NAMES[what].some((n) => n.toLowerCase() === p.name.toLowerCase())) ?? Object.values(props).find((p) => p.type === 'relation' && fits(p)) : pick(props, NAMES[what], types))
		if (property && !fits(property)) no(`${property.name} is related to another database than the one given with --${what}.`)
		if (!property) {
			const wanted = name ?? NAMES[what][0]
			const taken = props[wanted]
			if (taken) no(`${wanted} in your notes database is a ${kind(taken.type)} property, and Writer needs ${choice ? 'a Relation' : `a ${kind(options)} or a Relation`}. Choose another with ${flag}, or rename yours.`)
			return { at: choice ?? 'select', property: null, name: wanted }
		}
		return { at: property.type === 'relation' ? targetOf(property) : 'select', property, name: property.name }
	}

	const both = asked.folders === 'tags'
	const tags = side('tags', asked.tags, asked.tagsProperty, 'multi_select')
	if (both && tags.at === 'select') no('Folders can be pages of the tags database only when tags have one: add --tags new, or --tags <link>.')
	const folders = both ? null : side('folders', asked.folders, asked.foldersProperty, 'select')
	if (folders && folders.at !== 'select' && bare(folders.at) === bare(tags.at) && tags.at !== 'new') no('Folders and tags are the same database. Say which of its Types are folders, with --folder-types.')

	const tagsDb = tags.at !== 'select' && tags.at !== 'new' ? read(tags.at) : null
	const foldersDb = folders && folders.at !== 'select' && folders.at !== 'new' ? read(folders.at) : null

	// ── The databases of folders and tags ──
	const folderTypes = both ? (asked.folderTypes ?? (tagsDb ? [] : ['Folder'])) : []
	const type = tagsDb?.properties.Type?.type === 'select' ? tagsDb.properties.Type : null
	const typeNames = type?.select.options.map((o) => o.name) ?? []
	if (tagsDb && (both || asked.tagType)) {
		if (!type) no(`${tagsDb.title} needs a Select property named Type, to tell folders from tags.`)
		if (both && !folderTypes.length) no(`Which Types in ${tagsDb.title} are folders? Add --folder-types. It has: ${typeNames.join(', ')}.`)
		for (const t of [...folderTypes, ...(asked.tagType ? [asked.tagType] : [])]) if (!typeNames.includes(t)) no(`${tagsDb.title} has no Type named ${t}. It has: ${typeNames.join(', ')}.`)
	}
	const tagType = asked.tagType ?? (both && !tagsDb ? 'Tag' : null)
	const parentsDb = both ? tagsDb : foldersDb
	const newParents = both ? tags.at === 'new' : folders.at === 'new'
	const parentKey = both ? 'tags' : 'folders'
	const ownRelation = (p) => p.type === 'relation' && bare(targetOf(p)) === bare(parentsDb.id)
	const parent = parentsDb && (asked.parentProperty ? named(parentsDb.properties, asked.parentProperty, ['relation'], '--parent-property', parentKey) : Object.values(parentsDb.properties).find((p) => ownRelation(p) && NAMES.parent.some((n) => n.toLowerCase() === p.name.toLowerCase())))
	if (parent && !ownRelation(parent)) no(`${parent.name} is related to another database, so it can’t say which folder a folder is in.`)
	const parents = !!parent || !!newParents
	const archivedOf = (db) => (db ? pick(db.properties, NAMES.archived, ['checkbox']) : null)
	const archived = { notes: archivedOf(notes), tags: archivedOf(tagsDb), folders: archivedOf(foldersDb) }

	// ── What the block is bound to ──
	const title = { name: 'Name', type: 'title' }
	const checkbox = (p) => (p ? { archived: { name: p.name, type: 'checkbox' } } : {})
	const parentField = parents ? { parent: { name: parent?.name ?? 'Parent', type: 'relation', to: parentKey, back: both ? 'Sub-tags' : 'Subfolders', one: true } } : {}
	const created = Object.values(props).find((p) => p.type === 'created_time')
	const settings = props['Writer Settings']
	if (settings && settings.type !== 'rich_text') no(`Writer Settings in your notes database is a ${kind(settings.type)} property, and Writer needs it to be Text. Rename yours, and run this again.`)
	if (!created && props.Created) no('Created in your notes database isn’t a Created time property. Rename it, or add a Created time property with another name.')
	const field = (s, key, option) => ({ name: s.name, type: s.at === 'select' ? option : 'relation', ...(s.at !== 'select' && { to: key, back: 'Notes' }) })
	const bind = [
		{
			key: 'notes',
			fields: { title, ...(folders && { folder: { ...field(folders, 'folders', 'select'), one: true } }), tags: field(tags, 'tags', 'multi_select'), settings: { name: 'Writer Settings', type: 'rich_text' }, created: { name: created?.name ?? 'Created', type: 'created_time' }, ...checkbox(archived.notes) },
		},
		{ key: 'preferences', fields: PREFERENCES },
		...(tags.at !== 'select' ? [{ key: 'tags', fields: { title, ...((both || tagType) && { type: { name: 'Type', type: 'select' } }), ...(both && parentField), ...checkbox(archived.tags) } }] : []),
		...(folders && folders.at !== 'select' ? [{ key: 'folders', fields: { title, ...parentField, ...checkbox(archived.folders) } }] : []),
	]

	// ── In words, and the databases to make ──
	const one = (type) => ({ type, [type]: {} })
	const NEW = {
		tags: { title: 'Tags', properties: { Name: one('title'), ...((both || tagType) && { Type: { type: 'select', select: { options: [...new Set([...folderTypes, ...(tagType ? [tagType] : [])])].map((name) => ({ name })) } } }) } },
		folders: { title: 'Folders', properties: { Name: one('title') } },
		notes: { title: 'Notes', properties: { Name: one('title') } },
		preferences: { title: 'Preferences', properties: { Name: one('title'), Value: one('rich_text') } },
	}
	const use = {}
	const place = (key, id) => {
		if (id && id !== 'new') return void (use[key] = id)
		make.push({ key, ...NEW[key] })
		says.push(`Make a ${NEW[key].title} database`)
	}
	if (tags.at !== 'select') place('tags', tags.at)
	if (folders && folders.at !== 'select') place('folders', folders.at)
	place('notes', asked.notes)
	place('preferences', asked.preferences)

	if (notes) {
		says.push(`Use ${notes.title} for the notes`)
		const told = (what, s, db) => (s.property ? `${what}: its ${s.name} property${db ? `, related to ${db.title}` : ''}` : `${what}: a new property, ${s.name}${s.at === 'select' ? '' : `, related to ${db?.title ?? NEW[what.toLowerCase()].title}`}`)
		says.push(told('Tags', tags, tagsDb))
		says.push(both ? `Folders: the pages of ${tagsDb?.title ?? 'Tags'} whose Type is ${folderTypes.join(' or ')}` : told('Folders', folders, foldersDb))
		const more = [!settings && 'Writer Settings', !created && 'Created'].filter(Boolean)
		if (more.length) says.push(`Add to ${notes.title}: ${more.join(', ')}`)
		const hidden = Object.entries(archived).filter(([, p]) => p).map(([key]) => ({ notes, tags: tagsDb, folders: foldersDb })[key].title)
		if (hidden.length) says.push(`Leave out what’s checked as archived in ${hidden.join(' and ')}`)
	} else if (both) says.push(`Folders: the pages of ${tagsDb?.title ?? 'Tags'} whose Type is ${folderTypes.join(' or ')}`)
	if (parent) says.push(`Folders inside folders: the ${parent.name} property`)

	return {
		says,
		make,
		use,
		bind,
		setup: { tags: tags.at === 'select' ? undefined : tags.at, folders: both ? 'tags' : folders.at === 'select' ? undefined : folders.at, folderTypes: both ? folderTypes : undefined, tagType: tagType ?? undefined, tagsProperty: tags.name, foldersProperty: folders?.name ?? asked.foldersProperty, parentProperty: parent?.name },
		layout: { folders: both ? 'tags' : folders.at === 'select' ? 'select' : 'database', tags: tags.at === 'select' ? 'select' : 'database', folderTypes, tagType, parents, archived: Object.entries(archived).filter(([, p]) => p).map(([key]) => key) },
	}
}
