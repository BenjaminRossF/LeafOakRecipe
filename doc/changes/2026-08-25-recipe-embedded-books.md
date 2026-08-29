# Recipe detail embedded books

## Contract reconciliation

Single-recipe `GET /recipes/{recipeId}` responses now use `RecipeDetail` and include
up to five active embedded books. Collection recipe responses remain plain `Recipe`
objects. Recipe detail derives its badges and attached IDs from that embedded array;
it does not hydrate relationships with `GET /recipes/{recipeId}/books`. The relationship
collection endpoint and `getRecipeBooks()` remain available for other consumers.

Attach and detach are bodyless requests. The client sends only the recipe and book IDs
in the path, consumes the direct endpoint response, and then reloads the recipe detail.
The reload is the source of truth for relationship state, including empty or changed
server results. Same-intent operations are suppressed and opposite intents remain
serialized per recipe/book pair.

## Recovery behavior

The API transport retries a 401 once after token refresh. A 401 that survives refresh
follows the normal authentication failure path. 429 and 504 receive bounded transient
transport retries with backoff; these are not business-operation retries and do not
trigger login or invent a new attachment state.

Recipe detail no longer has a relationship hydration resource or relationship retry
control. The BookPicker retains its independent `GET /books` catalog recovery path.
