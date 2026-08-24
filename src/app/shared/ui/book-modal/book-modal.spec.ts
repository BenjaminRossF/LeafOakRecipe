import { TestBed } from '@angular/core/testing';
import { BookModal } from './book-modal';

describe('BookModal', () => {
  it('renders the dialog controls and emits normalized submitted values', async () => {
    await TestBed.configureTestingModule({ imports: [BookModal] }).compileComponents();
    const fixture = TestBed.createComponent(BookModal);
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    await fixture.whenStable();
    const name = fixture.nativeElement.querySelector('#book-name') as HTMLInputElement;
    name.value = 'Supper';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.nativeElement.querySelector('form').requestSubmit();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('input[type="radio"]').length).toBe(20);
    expect(submitted).toHaveBeenCalledWith({
      bookName: 'Supper',
      icon: 'Utensils',
      color: '#3F5C45',
    });
  });
});
