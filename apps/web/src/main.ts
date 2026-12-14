import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { providePrimeNG } from 'primeng/config';
import { AppComponent } from './app/app';
import { ClubTheme } from './theme';
bootstrapApplication(AppComponent, {
  providers: [
    provideAnimationsAsync(),
    providePrimeNG({
      theme: { preset: ClubTheme, options: { darkModeSelector: false } },
      ripple: false,
    }),
  ],
}).catch(console.error);
