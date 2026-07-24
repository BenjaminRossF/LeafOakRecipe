import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import {
  applyEach,
  FormField,
  form,
  maxLength,
  min,
  required,
  submit,
} from '@angular/forms/signals';
import { RECIPE_API, NewRecipe } from '@app/core/api/recipe-api';

const DESCRIPTION_MAX = 500;
const NAME_MAX = 80;
const INGREDIENT_NAME_MAX = 60;
const MIN_QUANTITY = 0.0001;

const EMPTY_INGREDIENT = { name: '', quantity: 0 } as const;

const INITIAL_MODEL: NewRecipe = {
  name: '',
  description: '',
  price: 0,
  ingredients: [{ name: '', quantity: 0 }],
};

@Component({
  selector: 'app-recipe-form',
  imports: [FormField, RouterLink],
  templateUrl: './recipe-form.html',
})
export default class RecipeForm {
  private readonly api = inject(RECIPE_API);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly model = signal<NewRecipe>({ ...INITIAL_MODEL });

  readonly form = form(this.model, (path) => {
    required(path.name);
    maxLength(path.name, NAME_MAX);

    required(path.description);
    maxLength(path.description, DESCRIPTION_MAX);

    required(path.price);
    min(path.price, 0);

    applyEach(path.ingredients, (ing) => {
      required(ing.name);
      maxLength(ing.name, INGREDIENT_NAME_MAX);
      required(ing.quantity);
      min(ing.quantity, MIN_QUANTITY);
    });
  });

  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly submitAttempted = signal(false);

  readonly descriptionMax = DESCRIPTION_MAX;
  readonly nameMax = NAME_MAX;
  readonly descriptionLength = computed(() => this.model().description.length);

  readonly invalidFields = computed<{ field: string; message: string }[]>(() => {
    const m = this.model();
    const items: { field: string; message: string }[] = [];

    if (this.form.name().invalid()) {
      const kind = this.firstErrorKind(this.form.name().errors());
      items.push({
        field: 'Name',
        message: kind === 'required' ? 'is required' : `must be ${NAME_MAX} characters or fewer`,
      });
    }
    if (this.form.description().invalid()) {
      const kind = this.firstErrorKind(this.form.description().errors());
      items.push({
        field: 'Description',
        message:
          kind === 'required' ? 'is required' : `must be ${DESCRIPTION_MAX} characters or fewer`,
      });
    }
    if (this.form.price().invalid()) {
      items.push({ field: 'Price', message: 'must be 0 or more' });
    }
    m.ingredients.forEach((_, i) => {
      const nameField = this.form.ingredients[i].name();
      const qtyField = this.form.ingredients[i].quantity();
      if (nameField.invalid()) {
        items.push({ field: `Ingredient ${i + 1} name`, message: 'is required' });
      }
      if (qtyField.invalid()) {
        items.push({ field: `Ingredient ${i + 1} quantity`, message: 'must be greater than 0' });
      }
    });
    return items;
  });

  constructor() {
    this.title.setTitle('New recipe · LeafOak');
  }

  showNameError(): boolean {
    return this.form.name().invalid() && this.form.name().touched();
  }
  showDescriptionError(): boolean {
    return this.form.description().invalid() && this.form.description().touched();
  }
  showPriceError(): boolean {
    return this.form.price().invalid() && this.form.price().touched();
  }
  showIngredientNameError(i: number): boolean {
    return this.form.ingredients[i].name().invalid() && this.form.ingredients[i].name().touched();
  }
  showIngredientQtyError(i: number): boolean {
    return (
      this.form.ingredients[i].quantity().invalid() && this.form.ingredients[i].quantity().touched()
    );
  }

  addIngredient(): void {
    this.model.update((m) => ({
      ...m,
      ingredients: [...m.ingredients, { ...EMPTY_INGREDIENT }],
    }));
  }

  removeIngredient(index: number): void {
    if (this.model().ingredients.length <= 1) return;
    this.model.update((m) => ({
      ...m,
      ingredients: m.ingredients.filter((_, i) => i !== index),
    }));
  }

  canRemoveIngredient(): boolean {
    return this.model().ingredients.length > 1;
  }

  async onSubmit(): Promise<void> {
    if (this.submitting()) return;
    this.submitError.set(null);
    this.submitAttempted.set(true);

    this.form.name().markAsTouched();
    this.form.description().markAsTouched();
    this.form.price().markAsTouched();
    for (let i = 0; i < this.model().ingredients.length; i++) {
      this.form.ingredients[i].name().markAsTouched();
      this.form.ingredients[i].quantity().markAsTouched();
    }

    this.submitting.set(true);
    try {
      const submitted = await submit(this.form, {
        action: async (field) => {
          const draft = field().value();
          const created = await this.api.create({
            name: draft.name.trim(),
            description: draft.description.trim(),
            price: Number(draft.price),
            ingredients: draft.ingredients
              .filter((i) => i.name.trim().length > 0)
              .map((i) => ({ name: i.name.trim(), quantity: Number(i.quantity) })),
          });
          await this.router.navigate(['/recipes', created.id]);
        },
        onInvalid: () => {
          queueMicrotask(() => this.focusFirstInvalid());
        },
      });

      if (!submitted) {
        this.focusFirstInvalid();
      }
    } catch (err) {
      console.error('[RecipeForm] submit failed', err);
      this.submitError.set('Could not save the recipe. Please try again.');
    } finally {
      this.submitting.set(false);
    }
  }

  private firstErrorKind(errors: readonly { kind: string }[]): string | null {
    return errors.length > 0 ? errors[0].kind : null;
  }

  private focusFirstInvalid(): void {
    const root = this.host.nativeElement as HTMLElement;
    const target = root.querySelector('input[aria-invalid="true"], textarea[aria-invalid="true"]');
    if (target instanceof HTMLElement) {
      target.focus();
    }
  }
}
