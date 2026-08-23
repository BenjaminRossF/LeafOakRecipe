import { DestroyRef, Service, inject, signal } from '@angular/core';

export interface ToastAction {
  label: string;
  callback: () => void;
  onInvalidated?: () => void;
}

export type ToastState =
  | { kind: 'visible'; message: string; action?: ToastAction }
  | { kind: 'pending'; message: string }
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string };

@Service()
export class ToastService {
  readonly state = signal<ToastState | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private generation = 0;
  private runningActionGeneration: number | undefined;
  private actionInvalidator: (() => void) | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearTimer());
  }

  show(message: string, action?: ToastAction): void {
    this.clearTimer();
    this.invalidateAction();
    const generation = ++this.generation;
    const activeAction = action
      ? {
          label: action.label,
          onInvalidated: action.onInvalidated,
          callback: () => {
            if (
              this.generation === generation &&
              (this.state()?.kind === 'visible' || this.runningActionGeneration === generation)
            ) {
              action.callback();
            }
          },
        }
      : undefined;
    this.actionInvalidator = activeAction?.onInvalidated;
    this.state.set({ kind: 'visible', message, action: activeAction });
    this.timer = setTimeout(() => {
      if (this.generation === generation) this.dismiss();
    }, 5000);
  }

  showError(message: string): void {
    this.clearTimer();
    this.invalidateAction();
    ++this.generation;
    this.state.set({ kind: 'error', message });
    this.timer = setTimeout(() => this.dismiss(), 5000);
  }

  runAction(): void {
    const current = this.state();
    if (current?.kind !== 'visible' || !current.action) return;

    const action = current.action;
    this.beginPending();
    this.runningActionGeneration = this.generation;
    try {
      action.callback();
    } finally {
      this.runningActionGeneration = undefined;
    }
  }

  beginPending(): void {
    if (this.state()?.kind === 'pending') return;
    if (this.state()?.kind !== 'visible') return;
    this.clearTimer();
    this.actionInvalidator = undefined;
    this.state.set({ kind: 'pending', message: 'Restoring…' });
  }

  resolveSuccess(message: string): void {
    this.clearTimer();
    this.invalidateAction();
    ++this.generation;
    this.state.set({ kind: 'success', message });
    this.timer = setTimeout(() => this.dismiss(), 5000);
  }

  dismiss(): void {
    this.clearTimer();
    this.invalidateAction();
    ++this.generation;
    this.state.set(null);
  }

  invalidate(): void {
    this.dismiss();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private invalidateAction(): void {
    const invalidator = this.actionInvalidator;
    this.actionInvalidator = undefined;
    invalidator?.();
  }
}
