# Recipe Browsing

## Pages

### Recipe list (`/recipes`)

**Layout:** responsive grid — 1 column (mobile), 2 (`sm`), 3 (`lg`). The list
header owns the authenticated **New recipe** action; it is not a header nav link.

**States (all first-class in the template):**

| State                 | User sees                                       |
| --------------------- | ----------------------------------------------- |
| Checking              | Account-readiness placeholder                   |
| Anonymous portal      | Private-shelf prompt + Log in action            |
| Authenticated loading | 6 card-shaped skeletons with `aria-busy="true"` |
| Authenticated error   | "Couldn't load more recipes." + retry           |
| Empty                 | "No recipes on the shelf yet."                  |
| No match              | "Nothing matches `X`." + Clear search button    |
| Success               | Result count + card grid + cursor actions       |

**Search:** client-side, no debounce (`computed()` is sync). The labeled input
uses the placeholder `Search recipes` and has a clear button. Results region is
`aria-live="polite"`. Anonymous users do not trigger a recipe API request.

**Books:** authenticated users see a compact `BookSelector` disclosure beside
search. It renders active results from `GET /books`, plus an **All books** option,
and selecting an option writes `bookId` while preserving other URL parameters.
The list then loads relationship pages from `GET /books/{bookId}/recipes`.
Title search remains local and combines with the server-side book filter.
Direct URLs resolve the selected book before loading recipes, including
recoverable pending-delete books. Missing, foreign, or expired books show an
unavailable state and are cleared only by explicit user action. Query changes
abort and invalidate prior requests; the initial query transition completes
before an unfiltered request can begin.

Recipe cards retain the rounded geometry while clipping the moss left rail to
the card corners; the link's visible keyboard focus remains outside the clipped
rail treatment.

### Recipe detail (`/recipes/:id`)

**Mobile:** single column in this order: back link, title/servings, ingredients,
then steps.

**Desktop:** 60/40 split — title/servings and steps stay in the content column;
the bordered ingredients ledger is a sticky panel on the right.

**Editing model:** per-part inline click-to-edit. Owners click the title itself or the servings count to edit it (a pencil appears on hover/focus). Each ingredient row is also a click-to-edit trigger with the shared pencil affordance; one row swaps to a three-field editor for name, quantity, and unit. Ingredient typing uses an 800 ms debounce and PATCHes the complete ingredients array. Enter saves and closes the row; Esc cancels only the pending debounce and restores the server-confirmed values; an in-flight PATCH still lands. Add only appends and opens an empty row; valid content in that row saves through the 800 ms debounce or Enter. Remove and reorder are icon-only row actions that PATCH immediately; removal stops at one remaining row. The bordered ingredient box remains the visual ledger container, not a border around each field. Steps are **per-step click-to-edit**: each step's text is the trigger, with a pencil on hover/focus; the editor is an auto-grow borderless textarea; **Enter** saves and closes, **Shift+Enter** inserts a newline, and **Esc** cancels. The ingredient and step structural rails use the shared icon interaction model. The "+ Add step"/"Add your first step" buttons are quiet, directly visible view-mode actions that append an empty row and open its editor. Remove/reorder PATCH immediately, while non-empty content edits, including added rows, commit through the 800 ms debounce or Enter; there are no ingredient or steps block **Edit**/**Done** buttons. The servings meta line is split: "N servings" sits below the title, and "N ingredients · N steps" sits below the steps section. Exactly one row or part is editable at a time; while an ingredient or step row is open, sibling triggers and structural rails stay mounted but inert (no re-flow). Non-owners see a fully read-only page with no edit affordances.

**Create flow:** the authenticated list-level "New recipe" action enters
`/recipes/new`. The route's `requireAuthenticated` guard waits for auth
readiness and redirects anonymous or pending direct navigation to `/recipes`
without calling the API. The following `createRecipeAndRedirect` guard POSTs a
blank recipe and redirects to `/recipes/:id` with `state: { isNew: true }` — the
title editor is already open and focused.

**States:**

| State             | User sees                                                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading           | Skeleton placeholder + "Loading recipe…" (SR)                                                                                                                                                                                                                                                              |
| Error             | "Couldn't load this recipe." + Browse recipes                                                                                                                                                                                                                                                              |
| Not found         | "That recipe isn't in the pantry." + Browse recipes                                                                                                                                                                                                                                                        |
| Success (view)    | Title, N servings (click-to-edit), steps, ingredient/step counts below the steps, ingredients ledger; owner sees title/servings triggers, per-row ingredient and step triggers, quiet hover-revealed icon rails, and directly visible add actions; there are no ingredient or steps block **Edit** buttons |
| Success (editing) | One ingredient row or part replaced by its editor; "Saving…"/"Saved" via the scoped save indicator; Enter saves and closes, Esc cancels, and invalid ingredient drafts stay open without PATCHing                                                                                                          |

### Delete, undo, and reconciliation

The owner-only detail Delete action first flushes and awaits any pending PATCH,
then requests the server's conditional soft delete. A successful response is
`PENDING_DELETE`; the detail navigates back to the list and the coordinator
shows one global Undo toast. The list removes the record locally using a
tombstone, then ignores stale pagination pages that contain that ID. Undo is
valid only while the server returns `PENDING_DELETE` with `undoUntil > now`.
The coordinator's operation ID prevents an older toast action from restoring a
newer delete, and the list reconciles the returned server recipe by ID or
reloads the first page. A pending recipe has no edit or delete affordances.

400, 404, and 409 outcomes are not silently retried. A 404 is treated as
missing or foreign-owner access; a 409 is an intended backend lifecycle
conflict, but its deployed status and any fresh-read policy are unverified.
The current frontend surfaces the failure rather than claiming an automatic
refresh. Timeout and other failures preserve a retryable error. This behavior
is intentionally separate from the global toast presentation.

## Recipe card (shared component)

## Book browsing and management

The authenticated list renders a compact `BookSelector` beside title search.
The disclosure uses ordinary buttons with `aria-pressed` selected state and
keeps **All books** available. Selecting a book navigates to
`/recipes?bookId=<id>` while preserving unrelated query parameters; clearing it
removes only `bookId`. The selected ID is resolved before loading, including a
pending book whose `undoUntil` has not expired. Missing, foreign, or expired
books show an inline unavailable state and remain in the URL until the user
explicitly clears the filter.

When `bookId` is selected, the list uses `GET /books/{bookId}/recipes`, not a
synthetic `/recipes` query parameter. Query transitions reset recipes, cursor,
errors, and loading state, abort prior work, and discard late results. Cursor
presence controls Load more even when hydration makes a page sparse or empty.
The title query is then applied by a local `computed()` over the returned page
results, so title and book filtering combine.

`BookCatalogService` is the sole loader and cache for the authenticated active
book catalog. `BookSelector` injects no API and emits selection, pagination,
retry, new-book, and manage-books intents. The list owns `bookId` transitions,
local search, and book create/edit/delete management. Management opens in the
feature-owned modal right-side drawer; the drawer is modal, traps focus, makes
the page inert, locks body scrolling, closes on Escape or backdrop activation,
and restores focus to the selector or a safe search fallback. The existing
`BookModal` remains the nested CRUD editor. Modal validation and API errors are
inline; relationship errors stay in the detail `BookPicker`.

Book deletion removes a book from active choices only after server confirmation,
clears a selected filter, and uses the shared five-second global Undo
arbitration. Relationships are retained; active relationship hydration omits
pending books.

Book badges are linked navigation controls; selector choices are independent
toggle controls, and neither is nested in another interactive element. Local
Express does not expose Book or RecipeBook endpoints, so repository tests use
typed fakes and do not establish local browser readiness. Production Book API
calls remain authenticated through the existing configured Cognito bearer-token
path; this does not change the token type, interceptor, authorizer, or
validation contract. Owner enforcement remains server-side: foreign resources
surface as 404/unavailable. No `userId` or ownership field is sent or edited,
and this frontend-only change includes no AWS/IaC work.

```html
<app-recipe-card [recipe]="recipe" />
```

Each card:

- **Meta row:** "N ingredients" (left) · price in tabular nums (right)
- **Title:** Bitter display font, 2-line clamp, moss-deep on hover
- **Description:** Source Sans 3, 3-line clamp, muted
- **Visual:** 3px moss left hairline, rounded-2xl card, warm shadow
- **Hit area:** entire card is one `<a>` wrapping `<RouterLink>`
- **Motion:** `translateY(-2px)` on hover, disabled on `prefers-reduced-motion`

### Input contract

```ts
@Component({ selector: 'app-recipe-card', ... })
export class RecipeCard {
  readonly recipe = input.required<Recipe>();
}
```

Presentational only — no data fetching, no `Router` navigation. Takes a `Recipe` and renders.

## Ingredients ledger (detail)

Ingredients render as definition rows:

```
| Name (left, ink)     | Quantity (right, tabular-nums, muted) |
|----------------------|----------------------------------------|
| Forest Mushroom      |                                300 g   |
| Sourdough slices     |                                    4   |
```

- Max height constrained (`max-h-[min(28rem,60vh)]`) with scroll for long lists
- Sticky on desktop (`md:sticky md:top-24`)
- Bordered rows, last row no border

## Accessibility

- Skip link targets `main#main-content`
- One `h1` per route; card titles are `h2`
- Search input has an `sr-only` `<label>` and the visible prompt is its
  `Search recipes` placeholder
- Results region: `aria-live="polite"` + `aria-busy`
- Focus rings on all interactive elements (leaf color, 2px + offset)
- Touch targets ≥ 44px (nav, back, clear)
- `prefers-reduced-motion` honored globally
- Editor swaps and row rails reserve their geometry so pending/save/delete
  states do not move neighboring content. Delete, Undo, and Dismiss announce
  their state through the eager toast outlet; focus returns to the next card,
  restored card, heading, or search fallback rather than disappearing.
- **Action icons:** ingredient and step rails use `@lucide/angular` `Pencil`,
  `Plus`, `ArrowUp`, `ArrowDown`, and `X` with the contracts in
  `doc/features/iconography.md`: icon-only buttons have complete accessible
  labels, pointer titles, visible focus, and at least 44 px hit areas.

## Design tokens

All design decisions (colors, fonts, shadows) live in `@theme { ... }` in `src/styles.css`. No per-component CSS. Component style budget is 4kB/8kB — utilities in templates stay well under.
