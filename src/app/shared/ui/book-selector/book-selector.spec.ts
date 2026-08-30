import { TestBed } from '@angular/core/testing';
import { Book } from '@app/core/models/book';
import { BookSelector } from './book-selector';

const makeBook = (id: string, name: string, icon = 'Soup', color = '#3F5C45'): Book => ({
  id,
  userId: 'user-1',
  bookName: name,
  normalizedBookName: name.toLowerCase(),
  icon,
  color,
  status: 'ACTIVE',
});

const books = [
  makeBook('one', 'Weeknight meals', 'Wine', '#FAF8F5'),
  makeBook('two', 'Summer baking', 'NotAnIcon', '#123456'),
];

describe('BookSelector', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [BookSelector] }).compileComponents();
  });

  async function render(overrides: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(BookSelector);
    fixture.componentRef.setInput('books', books);
    for (const [name, value] of Object.entries(overrides))
      fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    return fixture;
  }

  it('renders closed All books and selected-book triggers with accessible labels', async () => {
    const all = await render();
    const trigger = all.nativeElement.querySelector('[data-test="book-selector-trigger"]');
    expect(trigger.textContent).toContain('All books');
    expect(trigger.getAttribute('aria-label')).toBe('All books');

    const selected = await render({ selectedBook: books[0] });
    const selectedTrigger = selected.nativeElement.querySelector(
      '[data-test="book-selector-trigger"]',
    );
    expect(selectedTrigger.textContent).toContain('Weeknight meals');
    expect(selectedTrigger.getAttribute('aria-label')).toBe('Weeknight meals');
  });

  it('opens with every supplied book, selected semantics, actions, and actual icon branches', async () => {
    const fixture = await render({ selectedBook: books[0], hasMore: true });
    const trigger = fixture.nativeElement.querySelector('[data-test="book-selector-trigger"]');
    trigger.click();
    await fixture.whenStable();
    const panel = fixture.nativeElement.querySelector('section') as HTMLElement;
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Choose a book');
    expect(panel.textContent).toContain('All books');
    expect(panel.textContent).toContain('Weeknight meals');
    expect(panel.textContent).toContain('Summer baking');
    expect(panel.textContent).toContain('New book');
    expect(panel.textContent).toContain('Manage books');
    expect(panel.textContent).toContain('Load more');
    expect(panel.querySelectorAll('[aria-pressed="true"]').length).toBe(1);
    expect(panel.querySelector('svg[lucidewine]')).not.toBeNull();
    expect(panel.querySelector('svg[lucidecookie]')).not.toBeNull();
    expect(panel.querySelector('svg[lucidecheck]')).not.toBeNull();
  });

  it('uses arbitrary colors and readable foreground without color-only selection meaning', async () => {
    const fixture = await render({ selectedBook: books[1] });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    const bookButton = fixture.nativeElement.querySelectorAll('section button')[3] as HTMLElement;
    expect(bookButton.style.getPropertyValue('--book-color')).toBe('#123456');
    expect(bookButton.style.getPropertyValue('--book-foreground')).toBe('#FFFFFF');
    expect(bookButton.getAttribute('aria-pressed')).toBe('true');
    expect(bookButton.querySelector('[lucidecheck]')).not.toBeNull();
  });

  it('truncates long names visually while retaining the full accessible label', async () => {
    const longName = 'A very long book name that should remain available to assistive technology';
    const fixture = await render({ books: [makeBook('long', longName)] });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    const option = fixture.nativeElement.querySelectorAll('section button')[2] as HTMLElement;
    expect(option.getAttribute('aria-label')).toBe(longName);
    expect(option.querySelector('.truncate')).not.toBeNull();
    expect(option.querySelector('.truncate')?.getAttribute('title')).toBe(longName);
  });

  it('shows loading, empty, error/retry, and direct-link clear states', async () => {
    const fixture = await render({ isLoading: true, error: 'Offline', filterState: 'unavailable' });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Loading books...');
    expect(fixture.nativeElement.textContent).toContain('Offline');
    expect(fixture.nativeElement.textContent).toContain('Try again');
    expect(fixture.nativeElement.textContent).toContain('This book is unavailable.');
    expect(
      fixture.nativeElement.querySelector('[aria-label="Choose a book"] [role="alert"]'),
    ).not.toBeNull();

    const empty = await render({ books: [], filterState: 'pending' });
    empty.nativeElement.querySelector('button').click();
    await empty.whenStable();
    expect(empty.nativeElement.textContent).toContain('No books yet.');
    expect(empty.nativeElement.textContent).toContain('This book is pending deletion.');
  });

  it('emits selection and actions and restores focus when closing', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;
    const selected = vi.fn();
    const created = vi.fn();
    const managed = vi.fn();
    component.bookSelected.subscribe(selected);
    component.newBook.subscribe(created);
    component.manageBooks.subscribe(managed);
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    (fixture.nativeElement.querySelectorAll('section button')[2] as HTMLButtonElement).click();
    expect(selected).toHaveBeenCalledWith('one');
    expect(component.expanded()).toBe(false);
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    await fixture.whenStable();
    (fixture.nativeElement.querySelector('[aria-label="New book"]') as HTMLButtonElement)?.click();
    expect(created).toHaveBeenCalled();
    expect(component.expanded()).toBe(false);
    trigger.click();
    await fixture.whenStable();
    (
      fixture.nativeElement.querySelector('[aria-label="Manage books"]') as HTMLButtonElement
    )?.click();
    expect(managed).toHaveBeenCalled();
  });

  it('supports Escape, outside and inside pointerdown, Enter, and Space', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await fixture.whenStable();
    const panel = fixture.nativeElement.querySelector('section') as HTMLElement;
    panel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(component.expanded()).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.expanded()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    await fixture.whenStable();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(component.expanded()).toBe(false);
    trigger.click();
    await fixture.whenStable();
    const allBooks = fixture.nativeElement.querySelectorAll(
      'section button',
    )[1] as HTMLButtonElement;
    allBooks.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    allBooks.click();
    expect(component.expanded()).toBe(false);
    trigger.click();
    await fixture.whenStable();
    allBooks.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    allBooks.click();
    expect(component.expanded()).toBe(false);
  });

  it('clamps the panel to the viewport and removes global listeners on destroy', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 540,
      right: 795,
      bottom: 580,
      left: 755,
      width: 40,
      height: 40,
      x: 755,
      y: 540,
      toJSON: () => ({}),
    });
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    trigger.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const panel = fixture.nativeElement.querySelector('section') as HTMLElement;
    expect(panel.className).toContain('w-[min(22rem,calc(100vw-1rem))]');
    expect(panel.querySelector('.max-h-\\[70vh\\]')).not.toBeNull();
    expect(Number.parseFloat(panel.style.left)).toBeGreaterThanOrEqual(8);
    fixture.destroy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.expanded()).toBe(false);
  });
});
