import { Component, DestroyRef, ElementRef, computed, effect, inject, input, resource, signal, viewChild } from '@angular/core';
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
    loader: ({ params, abortSignal }) => (params ? this.userApi.getUserById(params, abortSignal) : Promise.resolve(undefined)),
  });

  readonly isEditing = signal(false);
  private _isNew = false;
  readonly isOwner = computed(() => {
    const recipe = this.recipeResource.value();
    const userId = this.auth.userId();
    return !!recipe && !!userId && recipe.userId === userId;
  });

  readonly saveStatus = signal<SaveStatus>('idle');
  readonly backendError = signal<string | null>(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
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
    applyEach(path.steps, (step) => { required(step); });
  });

  readonly titleMax = TITLE_MAX;
  readonly units = UNITS;
  readonly titleLength = computed(() => this.editModel().title.length);
  readonly titleInput = viewChild<ElementRef<HTMLInputElement>>('titleInput');

  constructor() {
    const nav = this.router.currentNavigation();
    this._isNew = !!nav?.extras?.state?.['isNew'];

    effect(() => {
      const recipe = this.recipeResource.value();
      if (this.recipeResource.isLoading()) { this.title.setTitle('Loading · LeafOak'); return; }
      if (recipe) { this.title.setTitle(`${recipe.title} · LeafOak`); }
      else { this.title.setTitle('Recipe not found · LeafOak'); }
    });

    effect(() => {
      const recipe = this.recipeResource.value();
      if (recipe && this._isNew && this.isOwner() && !this.isEditing()) {
        this.enterEditMode(recipe);
        this._isNew = false;
      }
    });

    effect(() => {
      if (this.isEditing()) { setTimeout(() => this.titleInput()?.nativeElement.focus(), 0); }
    });

    this.destroyRef.onDestroy(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
    });
  }

  enterEditMode(recipe: Recipe): void { this.editModel.set(structuredClone(recipe)); this.isEditing.set(true); }

  exitEditMode(): void {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; this.doSave(this.buildPatch()).finally(() => this.isEditing.set(false)); }
    else { this.isEditing.set(false); }
  }

  onFieldChange(): void { this.scheduleSave(); }

  onIngredientAdd(): void {
    this.editModel.update((m) => ({ ...m, ingredients: [...m.ingredients, { name: '', quantity: 0, unit: 'g' as Unit }] }));
    this.onFieldChange();
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="ingredient-row"]');
      (rows[rows.length - 1]?.querySelector('input') as HTMLInputElement | undefined)?.focus();
    }, 0);
  }

  onIngredientRemove(index: number): void {
    if (this.editModel().ingredients.length <= 1) return;
    this.editModel.update((m) => ({ ...m, ingredients: m.ingredients.filter((_, i) => i !== index) }));
    this.onFieldChange();
  }

  onStepAdd(): void {
    this.editModel.update((m) => ({ ...m, steps: [...m.steps, ''] }));
    this.onFieldChange();
    setTimeout(() => {
      const rows = this.host.nativeElement.querySelectorAll('[data-test="step-row"]');
      (rows[rows.length - 1]?.querySelector('textarea') as HTMLTextAreaElement | undefined)?.focus();
    }, 0);
  }

  onStepRemove(index: number): void {
    if (this.editModel().steps.length <= 1) return;
    this.editModel.update((m) => ({ ...m, steps: m.steps.filter((_, i) => i !== index) }));
    this.onFieldChange();
  }

  onStepMoveUp(index: number): void {
    if (index <= 0) return;
    this.editModel.update((m) => { const s = [...m.steps]; [s[index-1], s[index]] = [s[index], s[index-1]]; return { ...m, steps: s }; });
    this.onFieldChange();
  }

  onStepMoveDown(index: number): void {
    const steps = this.editModel().steps;
    if (index >= steps.length - 1) return;
    this.editModel.update((m) => { const s = [...m.steps]; [s[index], s[index+1]] = [s[index+1], s[index]]; return { ...m, steps: s }; });
    this.onFieldChange();
  }

  canRemoveStep(): boolean { return this.editModel().steps.length > 1; }
  canRemoveIngredient(): boolean { return this.editModel().ingredients.length > 1; }
  dismissBackendError(): void { this.backendError.set(null); }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveStatus.set('saving');
    this.saveTimer = setTimeout(() => this.doSave(this.buildPatch()), AUTO_SAVE_MS);
  }

  private buildPatch(): PatchRecipe {
    const m = this.editModel();
    return {
      title: m.title.trim() || 'Untitled Recipe',
      portion_number: m.portion_number,
      ingredients: m.ingredients.filter((i) => i.name.trim().length > 0),
      steps: m.steps.filter((s) => s.trim().length > 0),
    };
  }

  private async doSave(patch: PatchRecipe): Promise<void> {
    try {
      await this.api.updateRecipe(this.id(), patch);
      this.saveStatus.set('saved');
      if (this.savedTimeout) clearTimeout(this.savedTimeout);
      this.savedTimeout = setTimeout(() => { if (this.saveStatus() === 'saved') this.saveStatus.set('idle'); }, 3000);
    } catch (err) {
      if (err instanceof ApiErrorResponse && err.status === 403) {
        this.isEditing.set(false); this.saveStatus.set('error');
      } else if (err instanceof ApiErrorResponse && err.status === 400) {
        this.saveStatus.set('error'); this.backendError.set(err.body.error);
      } else {
        this.saveStatus.set('error');
      }
    }
  }

  private emptyRecipe(): Recipe {
    return { id: '', userId: '', title: '', portion_number: 1, ingredients: [], steps: [] };
  }
}
