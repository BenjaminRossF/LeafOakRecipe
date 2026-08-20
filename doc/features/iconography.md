# Iconography

LeafOak uses `@lucide/angular` for new UI action icons. Import named Lucide
components in the owning standalone component and render them with the
repository's established attribute syntax, for example
`<svg lucidePlus aria-hidden="true"></svg>`. The surrounding button owns the
accessible name.

| Action             | Icon                    | Button contract                                                                  |
| ------------------ | ----------------------- | -------------------------------------------------------------------------------- |
| Edit content       | `Pencil`                | Quiet hover/focus affordance; the whole content trigger remains clickable.       |
| Add row            | `Plus`                  | Icon-only, `aria-label="Add ingredient"`, `title="Add ingredient"`.              |
| Move earlier/later | `ArrowUp` / `ArrowDown` | Icon-only labels identify the row number and direction.                          |
| Remove row         | `X`                     | Icon-only label identifies the row; disabled when the minimum row guard applies. |
| Dismiss error      | `X`                     | Icon-only `Dismiss error` control.                                               |

Action buttons use at least a 44 px square hit area, visible focus styling,
and a complete accessible label even when the visual control is icon-only.
Do not put text inside an icon-only action button. Use `title` as a pointer
tooltip, never as the only accessible name. Fine-pointer controls may fade in;
coarse-pointer controls stay visible with `pointer-coarse:opacity-90`.

Existing custom inline SVG pencil icons in title/servings/steps are legacy
instances of the same visual language. New actions use Lucide; migrate old
icons only when the owning feature is intentionally changed.
