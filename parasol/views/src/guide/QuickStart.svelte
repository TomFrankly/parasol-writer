<script lang="ts">
	import { MemorySource, ViewHost, persistedViews } from '@parasolui/views'
	import { groupBy, makeView, type Field } from '@parasolui/views/core'
	import books from './books.json'

	// Each property: the key it has in a row's values, its name and its type.
	const fields: Field[] = [
		{ id: 'title', name: 'Title', type: 'text', primary: true },
		{ id: 'author', name: 'Author', type: 'text' },
		{ id: 'cover', name: 'Cover', type: 'image' },
		{
			id: 'genre',
			name: 'Genre',
			type: 'choice',
			options: [
				{ id: 'novel', label: 'Novel', hue: 'blue' },
				{ id: 'gothic', label: 'Gothic', hue: 'violet' },
				{ id: 'adventure', label: 'Adventure', hue: 'teal' },
			],
		},
		{ id: 'published', name: 'Published', type: 'date' },
		{ id: 'pages', name: 'Pages', type: 'number' },
		{ id: 'read', name: 'Read', type: 'checkbox' },
	]

	// A row is its id and its values by property id.
	const source = new MemorySource(
		fields,
		books.map(({ id, ...values }) => ({ id, values })),
	)

	// The saved views: the toolbar's tabs, kept in localStorage with every change made in them.
	const views = persistedViews('my-app:books:views', () => source.fields, () => {
		const board = makeView(source.fields, { name: 'By genre', kind: 'board' })
		groupBy(board, source.fields.find((f) => f.id === 'genre') ?? null)
		return [
			makeView(source.fields, { name: 'All books' }),
			makeView(source.fields, { name: 'Covers', kind: 'gallery' }),
			board,
			makeView(source.fields, { name: 'Published', kind: 'calendar', calendar: { field: 'published' } }),
		]
	})
</script>

<ViewHost {source} view={views.view} {views} />
