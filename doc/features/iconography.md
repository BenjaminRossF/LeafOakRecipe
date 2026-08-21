# Iconography

LeafOak uses `@lucide/angular` for new UI action icons. Import named Lucide
components in the owning standalone component and render them with the
repository's established attribute syntax, for example
`<svg lucidePlus aria-hidden="true"></svg>`. The surrounding button owns the
accessible name.

| Action             | Icon                    | Button contract                                                                                |
| ------------------ | ----------------------- | ---------------------------------------------------------------------------------------------- |
| Log in             | `LogIn`                 | Text button with `aria-label="Log in"`; starts the OIDC redirect.                              |
| Account disclosure | `User` + `ChevronDown`  | Text trigger with expanded state and `aria-label="Open account details"`.                      |
| Log out            | `LogOut`                | Text button inside the account disclosure; owns the logout action.                             |
| New recipe         | `Plus`                  | List-level icon-led link to `/recipes/new`; its text label remains visible on coarse pointers. |
| Edit content       | `Pencil`                | Quiet hover/focus affordance; the whole content trigger remains clickable.                     |
| Add row            | `Plus`                  | Icon-only, `aria-label="Add ingredient"`, `title="Add ingredient"`.                            |
| Move earlier/later | `ArrowUp` / `ArrowDown` | Icon-only labels identify the row number and direction.                                        |
| Remove row         | `X`                     | Icon-only label identifies the row; disabled when the minimum row guard applies.               |
| Clear or dismiss   | `X`                     | Icon-only `Clear search` or `Dismiss` control, depending on context.                           |
| Retry load         | `RotateCcw`             | Text button with retry wording and a visible retry icon.                                       |
| Loading            | `LoaderCircle`          | Decorative spinner; `aria-hidden="true"`, never the only loading announcement.                 |

Action buttons use at least a 44 px square hit area, visible `:focus-visible`
styling, and a complete accessible label even when the visual control is
icon-only. Do not put text inside an icon-only action button. Use `title` as a
pointer tooltip, never as the only accessible name. Fine-pointer affordances may
fade in; coarse-pointer controls remain visible with
`[@media(pointer:coarse)]:opacity-100`. The same 44 px and focus contracts apply
to clear, retry, account, login, and logout controls.

Existing custom inline SVG pencil icons in title/servings/steps are legacy
instances of the same visual language. New actions use Lucide; migrate old
icons only when the owning feature is intentionally changed.
