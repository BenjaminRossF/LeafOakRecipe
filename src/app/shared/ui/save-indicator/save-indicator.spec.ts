import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SaveIndicator } from './save-indicator';

describe('SaveIndicator', () => {
  let fixture: ComponentFixture<SaveIndicator>;
  let component: SaveIndicator;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SaveIndicator] }).compileComponents();
    fixture = TestBed.createComponent(SaveIndicator);
    component = fixture.componentInstance;
  });

  function setStatus(s: string) {
    fixture.componentRef.setInput('status', s);
    fixture.detectChanges();
  }
  const el = () => fixture.nativeElement as HTMLElement;

  it('renders nothing for idle', () => {
    setStatus('idle');
    expect(el().textContent?.trim()).toBe('');
  });
  it('renders Saving…', () => {
    setStatus('saving');
    expect(el().textContent).toContain('Saving');
  });
  it('renders Saved', () => {
    setStatus('saved');
    expect(el().textContent).toContain('Saved');
  });
  it('renders error', () => {
    setStatus('error');
    expect(el().textContent).toContain('Save failed');
  });
  it('has aria-live polite', () => {
    setStatus('saving');
    expect(el().querySelector('[aria-live]')?.getAttribute('aria-live')).toBe('polite');
  });
});
