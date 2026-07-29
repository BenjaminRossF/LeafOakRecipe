import { Component, input } from '@angular/core';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-save-indicator',
  templateUrl: './save-indicator.html',
})
export class SaveIndicator {
  readonly status = input.required<SaveStatus>();
}
