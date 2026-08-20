# Recipe Browsing

## Pages

### Recipe list (`/recipes`)

**Layout:** responsive grid — 1 column (mobile), 2 (`sm`), 3 (`lg`).

**States (all first-class in the template):**

| State         | User sees                                       |
| ------------- | ----------------------------------------------- |
| Loading       | 6 card-shaped skeletons with `aria-busy="true"` |
| Error         | "Couldn't load recipes." + refresh suggestion   |
| Catalog empty | "No recipes on the shelf yet."                  |
| No match      | "Nothing matches “X.”" + Clear search button    |
| Success       | Result count + card grid                        |

**Search:** client-side, no debounce (computed() is sync). Labeled input with clear button. Results region is `aria-live="polite"`.

### Recipe detail (`/recipes/:id`)

**Mobile:** single column — back link, title, meta, description, ingredients.

**Desktop:** 60/40 split — content left, sticky ingredients panel right.

**Editing model:** per-part inline click-to-edit. Owners click the title itself or the servings count to edit it (a pencil appears on hover/focus) and see an **Edit** button for ingredients; clicking a part swaps it for an inline editor with debounced auto-save. The title and servings editors are discreet content-style inputs (borderless, label and hint sr-only) with **Enter** as the only "done" (save & close) and **Esc** to cancel; the ingredients editor is a lightweight bordered form ending in a **Done** button. Steps are **per-step click-to-edit**: each step's text is the trigger, with a pencil on hover/focus; the editor is an auto-grow borderless textarea; **Enter** saves & closes, **Shift+Enter** inserts a newline, and **Esc** cancels. The ✕/↑/↓ controls are quiet hover-revealed rail actions for owners; the "+ Add step"/"Add your first step" buttons are quiet, directly visible view-mode actions that append an empty row and open its editor. Remove/reorder PATCH immediately, while non-empty content edits, including an added row, commit through the 800 ms debounce or Enter; there is no steps **Edit**/**Done** button anymore. The servings meta line is split: "N servings" sits below the title, and "N ingredients · N steps" sits below the steps section. Exactly one part is editable at a time; while a step editor is open, the other steps' triggers and the structural rail stay mounted but inert (no re-flow). Non-owners see a fully read-only page with no edit affordances.

**Create flow:** "New recipe" in the header POSTs a blank recipe via the `recipes/new` guard and redirects to `/recipes/:id` with `state: { isNew: true }` — the title editor is already open and focused.

**States:**

| State             | User sees                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading           | Skeleton placeholder + "Loading recipe…" (SR)                                                                                                                                                                                                                                                                                                  |
| Error             | "Couldn't load this recipe." + Browse recipes                                                                                                                                                                                                                                                                                                  |
| Not found         | "That recipe isn't in the pantry." + Browse recipes                                                                                                                                                                                                                                                                                            |
| Success (view)    | Title, N servings (click-to-edit), steps, ingredient/step counts below the steps, ingredients ledger; owner sees click-to-edit title and servings (pencil on hover/focus), per-step text triggers, a quiet hover-revealed ✕/↑/↓ rail, and directly visible quiet "+ Add step"/"Add your first step" actions; there is no steps **Edit** button |
| Success (editing) | One part replaced by its editor; "Saving…"/"Saved" via the save indicator; **Done** closes and saves (steps: Enter)                                                                                                                                                                                                                            |

## Recipe card (shared component)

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
- Search input has visible `<label>`
- Results region: `aria-live="polite"` + `aria-busy`
- Focus rings on all interactive elements (leaf color, 2px + offset)
- Touch targets ≥ 44px (nav, back, clear)
- `prefers-reduced-motion` honored globally

## Design tokens

All design decisions (colors, fonts, shadows) live in `@theme { ... }` in `src/styles.css`. No per-component CSS. Component style budget is 4kB/8kB — utilities in templates stay well under.
