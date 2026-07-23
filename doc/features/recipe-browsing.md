# Recipe Browsing

## Pages

### Recipe list (`/recipes`)

**Layout:** responsive grid — 1 column (mobile), 2 (`sm`), 3 (`lg`).

**States (all first-class in the template):**

| State | User sees |
|-------|-----------|
| Loading | 6 card-shaped skeletons with `aria-busy="true"` |
| Error | "Couldn't load recipes." + refresh suggestion |
| Catalog empty | "No recipes on the shelf yet." |
| No match | "Nothing matches “X.”" + Clear search button |
| Success | Result count + card grid |

**Search:** client-side, no debounce (computed() is sync). Labeled input with clear button. Results region is `aria-live="polite"`.

### Recipe detail (`/recipes/:id`)

**Mobile:** single column — back link, title, meta, description, ingredients.

**Desktop:** 60/40 split — content left, sticky ingredients panel right.

**States:**

| State | User sees |
|-------|-----------|
| Loading | Skeleton placeholder + "Loading recipe…" (SR) |
| Error | "Couldn't load this recipe." + Browse recipes |
| Not found | "That recipe isn't in the pantry." + Browse recipes |
| Success | Title, price · N ingredients, description, ingredients ledger |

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
