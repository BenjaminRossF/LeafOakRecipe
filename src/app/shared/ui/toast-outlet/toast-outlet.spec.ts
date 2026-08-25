import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '@app/core/toast/toast.service';
import { ToastOutlet } from './toast-outlet';

describe('ToastOutlet', () => {
  afterEach(async () => {
    try {
      TestBed.inject(ToastService).dismiss();
    } catch {
      // No service exists if setup failed before component creation.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders one accessible live region with labelled controls', async () => {
    await TestBed.configureTestingModule({ imports: [ToastOutlet] }).compileComponents();
    const fixture = TestBed.createComponent(ToastOutlet);
    const toast = TestBed.inject(ToastService);
    toast.show('Deleted “Soup”', { label: 'Undo', callback: () => undefined });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(1);
    expect(el.querySelector('[data-test="toast-action"]')?.getAttribute('aria-label')).toBe('Undo');
    expect(el.querySelector('[data-test="toast-dismiss"]')?.getAttribute('aria-label')).toBe(
      'Dismiss notification',
    );
    expect(el.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
    expect(el.firstElementChild?.className).toContain('env(safe-area-inset-left)');
  });

  it('does not offer dismissal while restoration is pending and uses reduced-motion-safe classes', async () => {
    await TestBed.configureTestingModule({ imports: [ToastOutlet] }).compileComponents();
    const fixture = TestBed.createComponent(ToastOutlet);
    const toast = TestBed.inject(ToastService);
    toast.show('Deleted', { label: 'Undo', callback: () => undefined });
    toast.runAction();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="toast-dismiss"]')).toBeNull();
    expect(el.querySelector('[data-test="toast"]')?.className).toContain('pb-');
    expect(el.querySelector('[data-test="toast"]')?.textContent).toContain('Restoring');
  });

  it('uses only fallback targets inside the application root', async () => {
    await TestBed.configureTestingModule({ imports: [ToastOutlet] }).compileComponents();
    const fixture = TestBed.createComponent(ToastOutlet);
    const toast = TestBed.inject(ToastService);
    const unrelated = document.createElement('button');
    unrelated.setAttribute('data-test', 'recipes-heading');
    document.body.append(unrelated);
    const localHeading = document.createElement('button');
    localHeading.setAttribute('data-test', 'recipes-heading');
    fixture.nativeElement.append(localHeading);
    const action = () => undefined;
    toast.show('Deleted', { label: 'Undo', callback: action });
    await fixture.whenStable();
    const undo = fixture.nativeElement.querySelector(
      '[data-test="toast-action"]',
    ) as HTMLButtonElement;
    undo.focus();
    undo.click();
    toast.resolveSuccess('Restored');
    await fixture.whenStable();
    expect(document.activeElement).toBe(localHeading);
    expect(document.activeElement).not.toBe(unrelated);
    unrelated.remove();
  });

  it('returns focus to the restored recipe link after visible Undo resolves', async () => {
    await TestBed.configureTestingModule({ imports: [ToastOutlet] }).compileComponents();
    const fixture = TestBed.createComponent(ToastOutlet);
    const toast = TestBed.inject(ToastService);
    const root = document.createElement('app-root');
    const restoredLink = document.createElement('a');
    restoredLink.setAttribute('data-test', 'restored-recipe-link');
    restoredLink.href = '/recipes/1';
    root.append(fixture.nativeElement, restoredLink);
    document.body.append(root);
    toast.show('Deleted', {
      label: 'Undo',
      callback: () => toast.resolveSuccess('Restored'),
    });
    await fixture.whenStable();
    const undo = fixture.nativeElement.querySelector(
      '[data-test="toast-action"]',
    ) as HTMLButtonElement;
    undo.focus();
    undo.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    expect(document.activeElement).toBe(restoredLink);
    root.remove();
  });

  it('returns focus to the book management control after book Undo resolves', async () => {
    await TestBed.configureTestingModule({ imports: [ToastOutlet] }).compileComponents();
    const fixture = TestBed.createComponent(ToastOutlet);
    const toast = TestBed.inject(ToastService);
    const root = document.createElement('app-root');
    const managementControl = document.createElement('button');
    managementControl.setAttribute('data-test', 'book-management-control');
    root.append(fixture.nativeElement, managementControl);
    document.body.append(root);
    toast.show('Deleted “Meals”.', {
      label: 'Undo',
      callback: () => toast.resolveSuccess('Restored “Meals”'),
    });
    await fixture.whenStable();
    const undo = fixture.nativeElement.querySelector(
      '[data-test="toast-action"]',
    ) as HTMLButtonElement;
    undo.focus();
    undo.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    expect(document.activeElement).toBe(managementControl);
    root.remove();
  });
});
