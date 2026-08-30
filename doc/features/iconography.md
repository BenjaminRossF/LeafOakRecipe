# Iconography

LeafOak uses `@lucide/angular` for new UI action icons. Import named Lucide
components in the owning standalone component and render them with the
repository's established attribute syntax, for example
`<svg lucidePlus aria-hidden="true"></svg>`. The surrounding button owns the
accessible name.

| Action              | Icon                      | Button contract                                                                                                |
| ------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Log in              | `LogIn`                   | Text button with `aria-label="Log in"`; starts the OIDC redirect.                                              |
| Account disclosure  | `User` + `ChevronDown`    | Text trigger with expanded state and `aria-label="Open account details"`.                                      |
| Log out             | `LogOut`                  | Text button inside the account disclosure; owns the logout action.                                             |
| New recipe          | `Plus`                    | List-level icon-led link to `/recipes/new`; its text label remains visible on coarse pointers.                 |
| Edit content        | `Pencil`                  | Quiet hover/focus affordance; the whole content trigger remains clickable.                                     |
| Add row             | `Plus`                    | Icon-only, `aria-label="Add ingredient"`, `title="Add ingredient"`.                                            |
| Move earlier/later  | `ArrowUp` / `ArrowDown`   | Icon-only labels identify the row number and direction.                                                        |
| Remove row          | `X`                       | Icon-only label identifies the row; disabled when the minimum row guard applies.                               |
| Row actions         | `Ellipsis`                | Owner-only touch disclosure trigger; its contextual label identifies the ingredient or step row.               |
| Recipe actions      | `Ellipsis`                | Owner-only disclosure beside the title; contains Delete and Add/remove books actions.                          |
| Books               | Book-specific icon        | `BookBadge` is a 44 px router link; `BookSelector` reuses the same decorative icon mapping for filter choices. |
| Clear or dismiss    | `X`                       | Icon-only `Clear search` or `Dismiss` control, depending on context.                                           |
| Retry load          | `RotateCcw`               | Text button with retry wording and a visible retry icon.                                                       |
| Loading             | `LoaderCircle`            | Decorative spinner; `aria-hidden="true"`, never the only loading announcement.                                 |
| Pending save/delete | `LoaderCircle` / `Trash2` | Pair with visible or screen-reader status text; never communicate pending state by color or icon alone.        |
| Undo                | `Undo2` or text           | Toast action has the accessible name `Undo`; remains disabled while restoration is pending.                    |
| Dismiss             | `X`                       | Toast notification control is labelled `Dismiss notification`; it is not the same as row Remove.               |

Action buttons use at least a 44 px square hit area, visible `:focus-visible`
styling, and a complete accessible label even when the visual control is
icon-only. Do not put text inside an icon-only action button. Use `title` as a
pointer tooltip, never as the only accessible name. Fine-pointer affordances may
fade in; coarse-pointer controls remain visible with
`[@media(pointer:coarse)]:opacity-100`. The same 44 px and focus contracts apply
to clear, retry, account, login, and logout controls.

Recipe-detail ingredient and step structural actions use Lucide `Ellipsis` for
the explicit touch disclosure trigger. Its label is contextual (`Actions for
ingredient N` or `Actions for step N`), and its `aria-expanded` state points to
the matching `aria-controls` panel. Each mounted panel is a labelled `role="group"`
(`[attr.aria-label]` carries the contextual `Actions for ...` name); closed panels are hidden and
inert. The panel's Move up, Move down, and Remove buttons retain their
row-specific accessible labels and normal Tab order when open. There is no
roving tabindex or custom arrow-key navigation: keyboard users use ordinary Tab
navigation and Escape to dismiss.

Reserved icon/action geometry must remain mounted while an editor is open or a
mutation is pending so adding status text, disabling delete, or showing Undo
does not shift focus targets or row content. Toast icons are decorative and
never replace the `role="status"`/`role="alert"` announcement.

Existing custom inline SVG pencil icons in title/servings/steps are legacy
instances of the same visual language. New actions use Lucide; migrate old
icons only when the owning feature is intentionally changed.

## Book icon and color set

The Book modal exposes exactly these Lucide choices, in this order:
`Wine`, `Martini`, `Utensils`, `Salad`, `CakeSlice`, `Croissant`, `Soup`,
`GitFork`, `IceCreamBowl`, and `Cookie`. `GitFork` is intentional: it is the
shared relationship/collection mark, not a generic replacement for the chosen
book icon. Icons in labels and badges are decorative (`aria-hidden="true"`);
the radio or link supplies the accessible name.

The ten default colors are canonical uppercase hex values: Cream `#FAF8F5`, Cream
deep `#F0EBE3`, Ink `#2C2416`, Moss
`#3F5C45`, Moss deep `#2A3D30`, Sage `#A8B5A0`, Leaf `#5B8A62`, Blue `#2F5D8C`,
Orange `#B4532A`, and Surface `#FFFCF8`. Global `@theme` tokens remain unchanged
and are not implied for every book color. `Ink muted` and `Danger` remain global
design tokens but are no longer book presets. The modal renders these as ten
native preset radios plus a separate custom `#RRGGBB` color input, which is
uppercased before submission. The modal preview and book badges share the pure
`readableForeground` helper; arbitrary colors use its deterministic invalid
fallback, and the color alone never communicates attachment, loading, error, or
pending state.

Decorative modal icons and swatches do not intercept pointer events, so the
44px label remains the activation target. Native radio semantics and visible
keyboard focus are preserved for every preset and the custom input. The shared
foreground choices are contrast-safe for the documented palette and representative
custom colors.

Book badges are single 44px links. `BookSelector` uses ordinary native buttons
with `aria-pressed`, an explicit check mark, and an **All books** option. Its
book icons and checks are non-interactive decorative reuse and are marked
`aria-hidden`; selected state is never conveyed by color alone. Selector and
picker choices are not nested in other controls. The detail `BookPicker` remains
the labelled native-checkbox control and its behavior is unchanged.

Book management opens in a modal right-side drawer. The drawer exposes one
topmost dialog, makes the page inert, traps focus, locks body scrolling, and
restores focus to the selector or a surviving fallback. Escape and outside
activation close the topmost layer first, so the nested `BookModal` closes before
the drawer. Active books populate choices; pending, loading, error, and
unavailable states are announced with status/error text and are not represented
by color or icon alone.

Book API calls remain on the production authenticated Cognito bearer-token path.
This icon and selector change does not alter the token type, interceptor,
authorizer, validation contract, server-side owner enforcement, or AWS/IaC
boundary. Foreign resources remain 404/unavailable; no `userId` or ownership
field is sent or edited.
