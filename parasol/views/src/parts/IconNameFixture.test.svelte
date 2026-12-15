<!-- Stands in for ParasolIcon in a test that checks which icon is drawn: the icon's name, in the DOM. -->
<script lang="ts">
	let { name, class: klass = '' }: { name: string; class?: string; label?: string } = $props()
</script>

<i class={klass} data-icon={name}></i>
