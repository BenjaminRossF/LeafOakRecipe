import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { applyEach, FormField, form, maxLength, min, required } from '@angular/forms/signals';
import { RECIPE_API, PatchRecipe } from '@app/core/api/recipe-api';
import { USER_API } from '@app/core/api/user-api';
import { AuthService } from '@app/core/auth/auth.service';
import { Recipe, Unit } from '@app/core/models/recipe';
import { ApiErrorResponse } from '@app/core/api/api-error';
import { SaveIndicator, SaveStatus } from '@shared/ui/save-indicator/save-indicator';
import { UserBadge } from '@shared/ui/user-badge/user-badge';

const TITLE_MAX = 80;
const INGREDIENT_NAME_MAX = 60;
const MIN_QUANTITY = 0.0001;
const AUTO_SAVE_MS = 800;
const UNITS: Unit[] = ['g', 'kg', 'mg', 'cup', 'spoon', 'l', 'ml'];

export type EditPart = 'title' | 'portion' | 'ingredients' | 'steps';

interface PendingSave {
  part: EditPart;
  timer: ReturnType<typeof setTimeout>;
}

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, FormField, SaveIndicator, UserBadge],
  templateUrl: './recipe-detail.html',
})
export default class RecipeDetail {
  private readonly api = inject(RECIPE_API);
  private readonly userApi = inject(USER_API);
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly id = input.required<string>();

  readonly recipeResource = resource({
    params: () => this.id(),
    loader: ({ params, abortSignal }) => this.api.getRecipeById(params, abortSignal),
  });

  readonly authorResource = resource({
    params: ({ chain }) => chain(this.recipeResource)?.userId,
    loader: ({ params, abortSignal }) =>
      params ? this.userApi.getUserById(params, abortSignal) : Promise.resolve(undefined),
  });

  private _isNew = false;
  readonly isOwner = computed(() => {
    const recipe = this.recipeResource.value();
    const userId = this.auth.userId();
    return !!recipe && !!userId && recipe.userId === userId;
  });

  /** The part currently being inline-edited, or null for the read-only view. */
  readonly editingPart = signal<EditPart | null>(null);
  readonly saveStatus = signal<SaveStatus>('idle');
  /** Part with an in-flight PATCH — drives per-part "Saving…" text and disables controls. */
  readonly savingPart = signal<EditPart | null>(null);
  readonly backendError = signal<string | null>(null);

  /** 404 = missing recipe OR cross-user access — backend never distinguishes (doc/api-reference.md GET /recipes/{id}). */
  isNotFoundError(err: unknown): boolean {
    return err instanceof ApiErrorResponse && err.status === 404;
  }

  private loginRedirected = false;
  private pendingSave: PendingSave | null = null;
  private savedTimeout: ReturnType<typeof setTimeout> | null = null;

  readonly editModel = signal<Recipe>(this.emptyRecipe());

  readonly recipeForm = form(this.editModel, (path) => {
    required(path.title);
    maxLength(path.title, TITLE_MAX);
    required(path.portion_number);
    min(path.portion_number, 1);
    applyEach(path.ingredients, (ing) => {
      required(ing.name);
      maxLength(ing.name, INGREDIENT_NAME_MAX);
      required(ing.quantity);
      min(ing.quantity, MIN_QUANTITY);
    });
    applyEach(path.steps, (step) => {
      required(step);
    });
  });

  readonly titleMax = TITLE_MAX;
  readonly units = UNITS;
  readonly titleLength = computed(() => this.editModel().title.length);
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  constructor() {
    const nav = this.router.currentNavigation();
    this._isNew = !!nav?.extras?.state?.['isNew'];

    effect(() => {
      const err = this.recipeResource.error();
      if (err) {
        this.title.setTitle(
          this.isNotFoundError(err) ? 'Recipe not found · LeafOak' : 'Recipe unavailable · LeafOak',
        );
        return;
      }
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) {
        this.title.setTitle('Loading · LeafOak');
        return;
      }
      if (recipe) {
        this.title.setTitle(`${recipe.title} · LeafOak`);
      } else {
        this.title.setTitle('Recipe not found · LeafOak');
      }
    });

    // New-recipe flow: land with the title already open for the owner.
    effect(() => {
      if (this.recipeResource.error()) {
        return;
      }
      const recipe = this.recipeResource.value();
      if (recipe && this._isNew && this.isOwner() && this.editingPart() === null) {
        this._isNew = false;
        this.startEditing('title');
      }
    });

    // GET /recipes/{id} is now authenticated (doc/api-reference.md). A 401 that
    // survives the API layer's refresh-and-retry means the session is genuinely
    // gone — send the user through login; authReturnPath restores this deep link.
    // loginRedirected guards against re-entering authorize() if the error signal
    // re-fires before navigation unmounts this component.
    effect(() => {
      const err = this.recipeResource.error();
      if (err instanceof ApiErrorResponse && err.status === 401 && !this.loginRedirected) {
        this.loginRedirected = true;
        this.auth.login();
      }
    });

    // Same-route param changes reuse this component instance (lazy loadComponent
    // route: /recipes/7 → /recipes/8 only updates the id input). Reset the edit
    // state machine whenever the id changes so a debounce timer or queued save
    // from the previous recipe can never target the new id with the old draft.
    effect(() => {
      this.id();
      if (this.pendingSave) {
        clearTimeout(this.pendingSave.timer);
        this.pendingSave = null;
      }
      if (this.savedTimeout) {
        clearTimeout(this.savedTimeout);
        this.savedTimeout = null;
      }
      this.editingPart.set(null);
      this.savingPart.set(null);
      this.saveStatus.set('idle');
      this.backendError.set(null);
    });

    this.destroyRef.onDestroy(() => {
      if (this.pendingSave) clearTimeout(this.pendingSave.timer);
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
    });
  }

  startEditing(part: EditPart): void {
    if (!this.isOwner()) return;
    const recipe = this.recipeResource.value();
    if (!recipe) return;
    // Flush any pending save from a previously edited part before switching.
    // Build the patch from the current model NOW (the model still holds the old
    // part's draft — editModel is replaced below).
    const pending = this.pendingSave;
    if (pending && pending.part !== part) {
      clearTimeout(pending.timer);
      this.pendingSave = null;
      void this.doSave(pending.part, this.buildPatch(pending.part));
    }
    this.editModel.set(structuredClone(recipe));
    this.editingPart.set(part);
    this.backendError.set(null);
    this.saveStatus.set('idle');
    setTimeout(() => this.focusFirstField(part), 0);
  }

  private focusFirstField(part: EditPart): void {
    const host = this.host.nativeElement as HTMLElement;
    if (part === 'title') {
      this.titleInput()?.nativeElement.focus();
      return;
    }
    if (part === 'portion') {
      (host.querySelector('#recipe-portion') as HTMLElement | null)?.focus();
      return;
    }
    const rowSelector =
      part === 'ingredients'
        ? '[data-test="ingredient-row"] [data-test="ingredient-name"]'
        : '[data-test="step-row"] [data-test="step-content"]';
    const addSelector =
      part === 'ingredients' ? '[data-test="add-ingredient"]' : '[data-test="add-step"]';
    // Empty editors (fresh recipe) have no rows: fall back to the "+ Add" button
    // so keyboard focus never lands on <body> (WCAG 2.4.3 focus order, 2.1.1 keyboard).
    (
      (host.querySelector(rowSelector) as HTMLElement | null) ??
      (host.querySelector(addSelector) as HTMLElement | null)
    )?.focus();
  }

  /**
   * Closes the editor and returns focus to the part's view-mode edit trigger —
   * the title button for title, the Edit button for every other part.
   */
  private closeEditor(part: EditPart): void {
    if (this.editingPart() !== part) return;
    this.editingPart.set(null);
    // Re-query after re-render: the view-mode button is destroyed while the
    // editor is open, so a captured reference would be disconnected.
    setTimeout(() => {
      (
        this.host.nativeElement.querySelector(`[data-test="edit-${part}"]`) as HTMLElement | null
      )?.focus();
    }, 0);
  }

  /** View-mode → edit affordance for a part while another part is being edited. */
  isEditing(part: EditPart): boolean {
    return this.editingPart() === part;
  }

  onFieldChange(part: EditPart): void {
    this.scheduleSave(part);
  }

  finishEditing(part: EditPart): void {
    if (this.pendingSave?.part === part) {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const patch = this.buildPatch(part);
    if (this.isPartDirty(part, patch)) {
      void this.doSave(part, patch, { closeOnSuccess: true });
    } else {
      this.closeEditor(part);
    }
  }

  /**
   * Discards the in-progress draft for a part (cancelling the pending debounce),
   * restores the edit model from the last server-confirmed value, and closes the
   * editor. Esc in the title input calls this with 'title'. An already in-flight
   * PATCH cannot be retracted — the server's result still lands (source of truth).
   */
  cancelEditing(part: EditPart): void {
    if (this.editingPart() !== part) return;
    if (this.pendingSave?.part === part) {
      clearTimeout(this.pendingSave.timer);
      this.pendingSave = null;
    }
    const recipe = this.recipeResource.value();
    if (recipe) this.editModel.set(structuredClone(recipe));
    this.saveStatus.set('idle');
    this.backendError.set(null);
    this.closeEditor(part);
  }

  onIngredientAdd(): void {
    this.editModel.update((m) => ({
      ...m,
      ingredients: [...m.ingredients, { name: '', quantity: 0, unit: 'g' as Unit }],
    }));
    this.onFieldChange('ingredients');
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="ingredient-row"]');
      (rows[rows.length - 1]?.querySelector('input') as HTMLInputElement | undefined)?.focus();
    }, 0);
  }

  onIngredientRemove(index: number): void {
    if (this.editModel().ingredients.length <= 1) return;
    this.editModel.update((m) => ({
      ...m,
      ingredients: m.ingredients.filter((_, i) => i !== index),
    }));
    this.onFieldChange('ingredients');
  }

  onStepAdd(): void {
    this.editModel.update((m) => ({ ...m, steps: [...m.steps, ''] }));
    this.onFieldChange('steps');
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="step-row"]');
      (
        rows[rows.length - 1]?.querySelector('textarea') as HTMLTextAreaElement | undefined
      )?.focus();
    }, 0);
  }

  onStepRemove(index: number): void {
    if (this.editModel().steps.length <= 1) return;
    this.editModel.update((m) => ({ ...m, steps: m.steps.filter((_, i) => i !== index) }));
    this.onFieldChange('steps');
  }

  onStepMoveUp(index: number): void {
    if (index <= 0) return;
    this.editModel.update((m) => {
      const s = [...m.steps];
      [s[index - 1], s[index]] = [s[index], s[index - 1]];
      return { ...m, steps: s };
    });
    this.onFieldChange('steps');
  }

  onStepMoveDown(index: number): void {
    const steps = this.editModel().steps;
    if (index >= steps.length - 1) return;
    this.editModel.update((m) => {
      const s = [...m.steps];
      [s[index], s[index + 1]] = [s[index + 1], s[index]];
      return { ...m, steps: s };
    });
    this.onFieldChange('steps');
  }

  canRemoveStep(): boolean {
    return this.editModel().steps.length > 1;
  }
  canRemoveIngredient(): boolean {
    return this.editModel().ingredients.length > 1;
  }
  dismissBackendError(): void {
    this.backendError.set(null);
  }

  private scheduleSave(part: EditPart): void {
    if (this.pendingSave) clearTimeout(this.pendingSave.timer);
    this.saveStatus.set('saving');
    this.pendingSave = {
      part,
      timer: setTimeout(() => {
        this.pendingSave = null;
        // Build the patch at FIRE time: the model has the latest keystroke by then.
        // Building it in the (input) handler can capture a stale value, because the
        // [formField] host listener runs after the template's (input) listener.
        void this.doSave(part, this.buildPatch(part));
      }, AUTO_SAVE_MS),
    };
  }

  /** Only the edited part's fields — the backend accepts single-field PatchRecipe bodies. */
  private buildPatch(part: EditPart): PatchRecipe {
    const m = this.editModel();
    switch (part) {
      case 'title':
        return { title: m.title.trim() || 'Untitled Recipe' };
      case 'portion':
        return { portion_number: Number.isFinite(m.portion_number) ? m.portion_number : 1 };
      case 'ingredients':
        return { ingredients: m.ingredients.filter((i) => i.name.trim().length > 0) };
      case 'steps':
        return { steps: m.steps.map((s) => s.trim()).filter((s) => s.length > 0) };
    }
  }

  private isPartDirty(part: EditPart, patch: PatchRecipe): boolean {
    const current = this.recipeResource.value();
    if (!current) return true;
    switch (part) {
      case 'title':
        return patch.title !== current.title;
      case 'portion':
        return patch.portion_number !== current.portion_number;
      case 'ingredients':
        return JSON.stringify(patch.ingredients) !== JSON.stringify(current.ingredients);
      case 'steps':
        return JSON.stringify(patch.steps) !== JSON.stringify(current.steps);
    }
  }

  private saveQueue: Promise<void> = Promise.resolve();

  private doSave(
    part: EditPart,
    patch: PatchRecipe,
    opts: { closeOnSuccess?: boolean } = {},
  ): Promise<void> {
    // Capture the target id NOW: the chain runs later, and the lazy route reuses
    // this instance across /recipes/:id navigations, so reading this.id() at
    // execution time could target a different recipe with the old draft.
    const id = this.id();
    this.savingPart.set(part);
    this.saveStatus.set('saving');
    // Serialize saves: the backend fetches-then-writes the full item, so concurrent
    // per-part PATCHes could interleave into a lost update; serialization also keeps
    // recipeResource.update(...) merge calls in request order.
    this.saveQueue = this.saveQueue
      .then(() => this.api.updateRecipe(id, patch))
      .then((saved) => {
        // Stale-save guard: if the route param changed while this PATCH was in
        // flight, the id-reset effect already cleared the edit state — skip every
        // side effect so recipe 7's response can never overwrite recipe 999's view.
        if (this.id() !== id) return;
        // PATCH 200 is contractually the full Recipe (doc/api-reference.md §PATCH),
        // but a response body that omits fields (observed: steps) must never
        // replace the whole loaded shape. Merge over the current value so every
        // field the template reads (recipe.steps.length, recipe.ingredients.length)
        // stays intact while still honoring the server's patched values.
        this.recipeResource.update((current) => ({ ...current, ...saved }));
        this.saveStatus.set('saved');
        if (this.savedTimeout) clearTimeout(this.savedTimeout);
        this.savedTimeout = setTimeout(() => {
          if (this.saveStatus() === 'saved') this.saveStatus.set('idle');
        }, 3000);
        if (opts.closeOnSuccess) this.closeEditor(part);
      })
      .catch((err) => {
        if (this.id() !== id) return; // stale failure — do not banner/navigate the new recipe
        if (err instanceof ApiErrorResponse && err.status === 404) {
          // doc/api-reference.md PATCH /recipes/{id} — deleted by another client/session,
          // or an ownership change (cross-user PATCH now returns 404, never 403):
          // "Display a 'This recipe no longer exists' message and navigate away — do not retry."
          // Keep the editor mounted so the banner renders before navigation unmounts.
          this.backendError.set('This recipe no longer exists');
          this.saveStatus.set('error');
          void this.router.navigate(['/recipes']);
        } else if (err instanceof ApiErrorResponse && err.status === 400) {
          this.saveStatus.set('error');
          this.backendError.set(err.body.error);
        } else {
          // Includes 401 (HttpRecipeApi refreshes and retries once; a 401 that
          // survives refresh lands here with the draft preserved).
          this.saveStatus.set('error');
        }
      })
      .finally(() => {
        if (this.id() === id && this.savingPart() === part) this.savingPart.set(null);
      });
    return this.saveQueue;
  }

  private emptyRecipe(): Recipe {
    return { id: '', userId: '', title: '', portion_number: 1, ingredients: [], steps: [] };
  }
}
