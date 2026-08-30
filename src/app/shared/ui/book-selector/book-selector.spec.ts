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

const canonicalBooks = [
  'Wine',
  'Martini',
  'Utensils',
  'Salad',
  'CakeSlice',
  'Croissant',
  'Soup',
  'GitFork',
  'IceCreamBowl',
].map((icon, index) => makeBook(`canonical-${index}`, icon, icon, '#3F5C45'));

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
    expect(panel.textContent).toContain('Load more books');
    expect(panel.querySelectorAll('[aria-pressed="true"]').length).toBe(1);
    expect(panel.querySelector('svg[lucidewine]')).not.toBeNull();
    expect(panel.querySelector('svg[lucidecookie]')).not.toBeNull();
    expect(panel.querySelector('svg[lucidecheck]')).not.toBeNull();
  });

  it('renders every canonical icon branch and the unknown-icon cookie fallback', async () => {
    const fixture = await render({
      books: [...canonicalBooks, makeBook('unknown', 'Unknown', 'Other')],
    });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    const panel = fixture.nativeElement.querySelector('section') as HTMLElement;
    for (const icon of canonicalBooks.map((book) => iconSelector(book.icon))) {
      expect(panel.querySelector(`svg[${icon}]`)).not.toBeNull();
    }
    expect(panel.querySelector('svg[lucidecookie]')).not.toBeNull();
  });

  it('uses the selected book icon and color marker on the closed trigger', async () => {
    const selected = makeBook('selected', 'Dark pantry', 'Martini', '#123456');
    const fixture = await render({ selectedBook: selected });
    const trigger = fixture.nativeElement.querySelector(
      '[data-test="book-selector-trigger"]',
    ) as HTMLElement;
    expect(trigger.querySelector('svg[lucidemartini]')).not.toBeNull();
    expect(trigger.querySelector('svg[lucidebookopen]')).toBeNull();
    expect(trigger.style.getPropertyValue('--book-color')).toBe('#123456');
    expect(trigger.querySelector('[data-test="book-selector-trigger-marker"]')).not.toBeNull();
    expect(trigger.textContent).toContain('Dark pantry');
  });

  it('uses arbitrary colors and readable foreground without color-only selection meaning', async () => {
    const fixture = await render({ selectedBook: books[1] });
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    const bookButton = fixture.nativeElement.querySelectorAll('section button')[3] as HTMLElement;
    expect(bookButton.style.getPropertyValue('--book-color')).toBe('#123456');
    expect(bookButton.querySelector('[data-test="book-selector-marker"]')).not.toBeNull();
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

  it('uses full-width mobile sizing and intrinsic desktop sizing for long labels', async () => {
    const fixture = await render({
      selectedBook: makeBook('long', 'A book with a very long name'),
    });
    const selector = fixture.nativeElement.querySelector(
      '[data-test="book-selector"]',
    ) as HTMLElement;
    const trigger = fixture.nativeElement.querySelector(
      '[data-test="book-selector-trigger"]',
    ) as HTMLElement;
    expect(selector.className).toContain('w-full');
    expect(selector.className).toContain('sm:w-auto');
    expect(trigger.className).toContain('w-full');
    expect(trigger.className).toContain('sm:w-auto');
    expect(trigger.className).toContain('max-w-full');
    expect(trigger.querySelector('.truncate')).not.toBeNull();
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
      fixture.nativeElement.querySelector('[data-test="book-selector-trigger"]')?.textContent,
    ).toContain('Unavailable book');
    expect(
      fixture.nativeElement.querySelector('[aria-label="Choose a book"] [role="alert"]'),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[aria-label="Unavailable book. Open to clear the book filter."]',
      ),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[aria-label="Choose a book"] [aria-label="Clear book filter"]',
      ),
    ).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[aria-label="Choose a book"] button:first-child [lucidecheck]',
      ),
    ).toBeNull();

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
    const newBook = fixture.nativeElement.querySelector(
      '[aria-label="New book"]',
    ) as HTMLButtonElement;
    newBook.click();
    expect(created).toHaveBeenCalled();
    expect(component.expanded()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    await fixture.whenStable();
    const manage = fixture.nativeElement.querySelector(
      '[aria-label="Manage books"]',
    ) as HTMLButtonElement;
    manage.click();
    expect(managed).toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  it('emits retry and load more actions', async () => {
    const fixture = await render({ error: 'Offline', hasMore: true });
    const component = fixture.componentInstance;
    const retry = vi.fn();
    const loadMore = vi.fn();
    component.retry.subscribe(retry);
    component.loadMore.subscribe(loadMore);
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    (
      fixture.nativeElement.querySelector('button[aria-label="Try again"]') as HTMLButtonElement
    ).click();
    fixture.nativeElement.querySelector('button:not([aria-label])') as HTMLButtonElement;
    const load = [...fixture.nativeElement.querySelectorAll('section button')].find((button) =>
      button.textContent?.includes('Load more books'),
    ) as HTMLButtonElement;
    load.click();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(loadMore).toHaveBeenCalledTimes(1);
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
    expect(component.expanded()).toBe(false);
    trigger.click();
    await fixture.whenStable();
    allBooks.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(component.expanded()).toBe(false);
  });

  it('restores focus to an external launcher or safe page fallback on destroy', async () => {
    const launcher = document.createElement('button');
    document.body.append(launcher);
    const fallback = document.createElement('h1');
    fallback.tabIndex = -1;
    document.body.append(fallback);
    try {
      launcher.focus();
      const fixture = await render();
      const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      trigger.click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 10));
      fixture.destroy();
      expect(document.activeElement).toBe(launcher);

      const second = await render();
      const secondTrigger = second.nativeElement.querySelector('button') as HTMLButtonElement;
      secondTrigger.click();
      await second.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 10));
      launcher.remove();
      second.destroy();
      expect(document.activeElement).toBe(fallback);
    } finally {
      launcher.remove();
      fallback.remove();
    }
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
    expect(panel.className).toContain('w-[min(16.5rem,calc(100vw-1rem))]');
    expect(panel.querySelector('.max-h-\\[70vh\\]')).not.toBeNull();
    expect(Number.parseFloat(panel.style.left)).toBeGreaterThanOrEqual(8);
    const keydownRemove = vi.spyOn(document, 'removeEventListener');
    const resizeRemove = vi.spyOn(window, 'removeEventListener');
    fixture.destroy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.expanded()).toBe(false);
    expect(keydownRemove).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(keydownRemove).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(resizeRemove).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(resizeRemove).toHaveBeenCalledWith('scroll', expect.any(Function), true);
  });
});

function iconSelector(icon: string): string {
  return `lucide${icon.toLowerCase()}`;
}
