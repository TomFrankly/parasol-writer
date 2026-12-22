/**
 * The views' quieter takes on the kit Button (`@parasolui/ui/button`), passed as its `class`. The kit
 * draws the hover, press, focus ring and disabled look; these only set the muted text, the normal
 * weight and the tighter padding the views' toolbars and panels use.
 */

/** A ghost `size="sm"` text button: toolbar tools, panel links ("Add a filter", "Clear all"). */
export const quiet = 'gap-1.5 px-2 font-normal text-muted-foreground'

/** A ghost icon button (`size="icon-sm"` / `"icon-xs"`) in muted text. */
export const quietIcon = 'text-muted-foreground'

/**
 * An outline picker in a panel rule (a field, a test, a direction): a default-size Button, so it is as tall as the kit
 * Select's trigger (32px) and the panel's fields. Shrinks and clips its label.
 */
export const pick = 'dvp-pick min-w-0 shrink justify-start gap-1.5 px-2 font-normal bg-transparent dark:bg-transparent border-input dark:border-input hover:border-(--input-hover)'

/** A kit Input in a panel: the pickers' height (the kit Select's, 32px) and their side padding. */
export const panelField = 'h-8 px-2'

/** A chip in the filter bar (the sort chip, a group's, a rule's): a ghost `size="xs"` Button as a pill filled with the theme's primary tint (the colors are panel.css's --dv-chip-*). */
export const chip = 'dv-chip-group h-7 gap-1.5 px-2.5 font-medium rounded-full bg-(--dv-chip-fill) text-primary-text hover:bg-(--dv-chip-fill-hover) hover:text-primary-text aria-expanded:bg-(--dv-chip-fill-open) aria-expanded:text-primary-text'
