import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UserBadge } from './user-badge';

describe('UserBadge', () => {
  let comp: UserBadge;
  let fixture: ComponentFixture<UserBadge>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [UserBadge] }).compileComponents();
    fixture = TestBed.createComponent(UserBadge);
    comp = fixture.componentInstance;
  });
  const el = () => fixture.nativeElement as HTMLElement;

  it('shows skeleton when loading', () => {
    fixture.componentRef.setInput('isLoading', true);
    fixture.detectChanges();
    expect(el().querySelector('.animate-pulse')).not.toBeNull();
  });
  it('shows author name when loaded', () => {
    fixture.componentRef.setInput('user', { id: '1', name: 'Alice', email: 'a@b.com' });
    fixture.componentRef.setInput('isLoading', false);
    fixture.detectChanges();
    expect(el().textContent).toContain('Alice');
  });
  it('shows unknown author when user is undefined and not loading', () => {
    fixture.componentRef.setInput('isLoading', false);
    fixture.detectChanges();
    expect(el().textContent).toContain('unknown author');
  });
});
