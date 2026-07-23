# Reactive State

## Approach

All async state (loading, data, error) is managed through Angular 22's `resource()` primitive. Client-side filtering uses `signal()` + `computed()`. `effect()` is reserved exclusively for document title updates.

## State model (every feature component)

Each component that loads data follows the same shape:

```
component
├── input()                    // route params (detail only)
├── resource()                 // async API call → { isLoading, value, error }
├── signal()                   // client-side mutation (e.g., search query)
├── computed()                 // filtered/derived view
└── effect()                   // side effects only (document title)
```

## Recipe list state

```ts
readonly search = signal('');

readonly recipesResource = resource({
  loader: ({ abortSignal }) => this.api.getAll(abortSignal),
});

readonly filteredRecipes = computed(() => {
  const list = this.recipesResource.value() ?? [];
  const q = this.search().trim().toLowerCase();
  return q ? list.filter((r) => r.name.toLowerCase().includes(q)) : list;
});
```

**Why not `effect()` for filtering?** Because search is triggered by user input, not by side effects. `computed()` is purely declarative: when `search` or `recipesResource.value()` changes, `filteredRecipes` recomputes automatically.

## Recipe detail state

```ts
readonly id = input.required<number, string>({ transform: numberAttribute });

readonly recipeResource = resource({
  params: () => this.id(),
  loader: ({ params, abortSignal }) => this.api.getById(params, abortSignal),
});
```

- `params` is a reactive function. When `id` changes (new route), the resource re-fires.
- `abortSignal` is passed through to the API. If the user navigates before the previous load completes, Angular aborts the signal and the mock rejects with `AbortError`.

## Effect usage (document titles only)

```ts
constructor() {
  effect(() => {
    const recipe = this.recipeResource.value();
    if (this.recipeResource.isLoading()) {
      this.title.setTitle('Loading · LeafOak');
    } else if (recipe) {
      this.title.setTitle(`${recipe.name} · LeafOak`);
    } else {
      this.title.setTitle('Recipe not found · LeafOak');
    }
  });
}
```

`effect()` is **forbidden** for data fetching. It runs after every reactive dependency change and has no built-in cancellation, error handling, or loading status. `resource()` handles all three.

## Template state rendering

Every `resource()` maps to 4 template branches:

```html
@if (resource.isLoading()) {
  <!-- skeleton + sr-only text -->
}
@else if (resource.error()) {
  <!-- error card + recovery action -->
}
@else if (!resource.value()) {
  <!-- empty/404 state + browse link -->
}
@else {
  <!-- success: render data -->
}
```

## Search (client-side only)

- **Debounce:** none. `computed()` is synchronous and cheap for 8 recipes. When the catalog grows beyond client-side filtering, move filtering to the API.
- **Clear button:** visible only when `search` is non-empty. Resets the signal to `''`.
- **Live count:** "8 recipes" / "3 matching “pasta”" — computed from `filteredRecipes().length`.

## Cancellation

The `AbortSignal` is wired end-to-end:

```
template @if branch unmounts
  → resource() destroys
    → abortSignal triggers
      → mock Promise rejects with AbortError
        → resource sets error state
          → template shows error (if still mounted) or nothing (if navigated away)
```

This prevents stale detail data when the user clicks back quickly.
