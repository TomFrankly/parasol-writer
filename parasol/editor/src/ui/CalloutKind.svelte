<!--
  @component
  A callout's head in the page editor (ui/views.ts mounts it into the head the callout extension
  draws): its icon, which opens the kit's icon picker, and with a kind the kind's name, which opens
  a menu of the five kinds. On a read-only page they're shown, never changed.

  On the kit's DropdownMenu, IconPicker and tooltips.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { EditableIcon } from '@parasolui/ui/icon-picker'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { CALLOUT_ICONS, CALLOUT_KINDS, CALLOUT_LABELS, type CalloutControl, type CalloutIcon, type CalloutKind } from '../extensions/callout'

	let {
		kind,
		icon,
		control,
	}: {
		/** The callout's kind now, or null. */
		kind: CalloutKind | null
		/** The callout's icon now (an icon value), or null. */
		icon: CalloutIcon | null
		control: CalloutControl
	} = $props()

	let open = $state(false)
</script>

{#if icon}
	<span class="pm-callout-icon">
		<EditableIcon value={icon} onchange={control.editable() ? (i) => control.pickIcon(i) : undefined} size="1.125rem" label="Callout icon" data-testid="callout-icon" />
	</span>
{/if}
{#if kind}
	<DropdownMenu.Root bind:open={() => open, (v) => (open = v && control.editable())}>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<!-- The same button the callout extension draws without the kit (view.ts), so both look alike (editor-doc.css). -->
				<button {...props} type="button" tabindex={-1} class="pm-callout-kind" data-testid="callout-kind" onmousedown={(e) => e.preventDefault()} {@attach shellTooltip({ text: 'Change kind' })}>
					<span>{CALLOUT_LABELS[kind]}</span><ParasolIcon name="lucide:chevron-down" class="pm-callout-chevron" />
				</button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			class="min-w-44"
			align="start"
			onCloseAutoFocus={(e) => {
				e.preventDefault()
				control.done()
			}}
		>
			<DropdownMenu.RadioGroup value={kind} onValueChange={(v) => control.pick(v as CalloutKind)}>
				{#each CALLOUT_KINDS as k (k)}
					<DropdownMenu.RadioItem value={k} data-callout-option={k} data-testid="callout-kind-{k}"><ParasolIcon name={CALLOUT_ICONS[k]} />{CALLOUT_LABELS[k]}</DropdownMenu.RadioItem>
				{/each}
			</DropdownMenu.RadioGroup>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
