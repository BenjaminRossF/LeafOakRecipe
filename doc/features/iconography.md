# Iconography

LeafOak uses `@lucide/angular` for new UI action icons. Import named Lucide
components in the owning standalone component and render them with the
repository's established attribute syntax, for example
`<svg lucidePlus aria-hidden="true"></svg>`. The surrounding button owns the
accessible name.

| Action              | Icon                      | Button contract                                                                                         |
| ------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------- |
| Log in              | `LogIn`                   | Text button with `aria-label="Log in"`; starts the OIDC redirect.                                       |
| Account disclosure  | `User` + `ChevronDown`    | Text trigger with expanded state and `aria-label="Open account details"`.                               |
| Log out             | `LogOut`                  | Text button inside the account disclosure; owns the logout action.                                      |
| New recipe          | `Plus`                    | List-level icon-led link to `/recipes/new`; its text label remains visible on coarse pointers.          |
| Edit content        | `Pencil`                  | Quiet hover/focus affordance; the whole content trigger remains clickable.                              |
| Add row             | `Plus`                    | Icon-only, `aria-label="Add ingredient"`, `title="Add ingredient"`.                                     |
| Move earlier/later  | `ArrowUp` / `ArrowDown`   | Icon-only labels identify the row number and direction.                                                 |
| Remove row          | `X`                       | Icon-only label identifies the row; disabled when the minimum row guard applies.                        |
| Row actions         | `Ellipsis`                | Owner-only touch disclosure trigger; its contextual label identifies the ingredient or step row.        |
| Recipe actions      | `Ellipsis`                | Owner-only disclosure beside the title; contains Delete and Add/remove books actions.                   |
| Books               | Book-specific icon        | `BookBadge` is a 44 px router link to the matching `bookId` recipe filter.                              |
| Clear or dismiss    | `X`                       | Icon-only `Clear search` or `Dismiss` control, depending on context.                                    |
| Retry load          | `RotateCcw`               | Text button with retry wording and a visible retry icon.                                                |
| Loading             | `LoaderCircle`            | Decorative spinner; `aria-hidden="true"`, never the only loading announcement.                          |
| Pending save/delete | `LoaderCircle` / `Trash2` | Pair with visible or screen-reader status text; never communicate pending state by color or icon alone. |
| Undo                | `Undo2` or text           | Toast action has the accessible name `Undo`; remains disabled while restoration is pending.             |
| Dismiss             | `X`                       | Toast notification control is labelled `Dismiss notification`; it is not the same as row Remove.        |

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
