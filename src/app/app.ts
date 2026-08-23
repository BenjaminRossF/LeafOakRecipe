import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './layout/header/header';
import { ToastOutlet } from '@shared/ui/toast-outlet/toast-outlet';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Header, ToastOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
