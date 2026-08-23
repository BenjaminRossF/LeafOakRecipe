import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  afterEach(async () => {
    try {
      TestBed.inject(ToastService).invalidate();
    } catch {
      // The test injector may not have been configured after an early failure.
    }
    await TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('replaces notifications and makes actions single-use', () => {
    const service = TestBed.inject(ToastService);
    const callback = vi.fn();
    service.show('First', { label: 'Undo', callback });
    service.show('Second');
    service.runAction();
    expect(callback).not.toHaveBeenCalled();
    expect(service.state()).toEqual({ kind: 'visible', message: 'Second' });
  });

  it('makes an expired action inert', async () => {
    const service = TestBed.inject(ToastService);
    const callback = vi.fn();
    service.show('Deleted', { label: 'Undo', callback });
    const visible = service.state();
    expect(visible?.kind).toBe('visible');
    if (visible?.kind !== 'visible') throw new Error('expected visible toast');
    const staleAction = visible.action!;
    await new Promise((resolve) => setTimeout(resolve, 5100));
    staleAction.callback();
    expect(callback).not.toHaveBeenCalled();
  }, 6500);

  it('makes dismissed and replaced actions inert', () => {
    const service = TestBed.inject(ToastService);
    const dismissed = vi.fn();
    service.show('Deleted', { label: 'Undo', callback: dismissed });
    const visibleBeforeDismiss = service.state();
    expect(visibleBeforeDismiss?.kind).toBe('visible');
    if (visibleBeforeDismiss?.kind !== 'visible') throw new Error('expected visible toast');
    const dismissedAction = visibleBeforeDismiss.action!;
    service.dismiss();
    dismissedAction.callback();
    expect(dismissed).not.toHaveBeenCalled();

    const replaced = vi.fn();
    service.show('Deleted', { label: 'Undo', callback: replaced });
    const visibleBeforeReplace = service.state();
    expect(visibleBeforeReplace?.kind).toBe('visible');
    if (visibleBeforeReplace?.kind !== 'visible') throw new Error('expected visible toast');
    const replacedAction = visibleBeforeReplace.action!;
    service.show('New deletion');
    replacedAction.callback();
    expect(replaced).not.toHaveBeenCalled();
  });

  it('keeps the notification pending while an action runs', () => {
    const service = TestBed.inject(ToastService);
    service.show('Deleted', { label: 'Undo', callback: vi.fn() });
    service.runAction();
    service.runAction();
    expect(service.state()).toEqual({ kind: 'pending', message: 'Restoring…' });
  });

  it('keeps Undo pending until its callback resolves', async () => {
    const service = TestBed.inject(ToastService);
    let resolve!: () => void;
    service.show('Deleted', {
      label: 'Undo',
      callback: () => void new Promise<void>((r) => (resolve = r)),
    });
    service.runAction();
    expect(service.state()).toEqual({ kind: 'pending', message: 'Restoring…' });
    resolve();
    await Promise.resolve();
    expect(service.state()).toEqual({ kind: 'pending', message: 'Restoring…' });
  });

  it('replaces pending and visible state when invalidated', () => {
    const service = TestBed.inject(ToastService);
    service.show('Deleted');
    service.invalidate();
    expect(service.state()).toBeNull();
    service.show('Deleted', { label: 'Undo', callback: vi.fn() });
    service.runAction();
    service.invalidate();
    expect(service.state()).toBeNull();
  });

  it('expires after five seconds and supports replacement and errors', async () => {
    const service = TestBed.inject(ToastService);
    service.show('Deleted');
    await new Promise((resolve) => setTimeout(resolve, 5100));
    expect(service.state()).toBeNull();
    service.show('Deleted');
    service.showError('Restore failed');
    expect(service.state()).toEqual({ kind: 'error', message: 'Restore failed' });
    await new Promise((resolve) => setTimeout(resolve, 5100));
    expect(service.state()).toBeNull();
  }, 13000);
});
