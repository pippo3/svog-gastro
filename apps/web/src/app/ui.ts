import { ChangeDetectionStrategy, Component, input } from '@angular/core';
/** Stellt ein lokal ausgeliefertes PrimeIcon ohne externe Ressourcen dar. */
@Component({
  selector: 'app-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<i [class]="'pi pi-' + name()" aria-hidden="true"></i>`,
})
export class IconComponent {
  name = input('check');
}
/** Zeichnet eine lokale SVG-Artikelillustration mit den Corporate-Design-Farben. */
@Component({
  selector: 'app-art',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <svg viewBox="0 0 160 110" role="img" [attr.aria-label]="label()" class="product-art">
    <ellipse cx="80" cy="101" rx="41" ry="5" fill="var(--color-art-shadow)" />
    @if (['coffee', 'tea', 'wine'].includes(kind())) {
      <path
        d="M52 39h52v30c0 20-52 20-52 0z"
        fill="var(--color-art-ceramic)"
        stroke="var(--color-art-outline)"
        stroke-width="2"
      />
      <path
        d="M104 44h8c19 0 17 26-8 26"
        fill="none"
        stroke="var(--color-art-outline)"
        stroke-width="5"
      />
      <ellipse
        cx="78"
        cy="39"
        rx="26"
        ry="6"
        [attr.fill]="kind() === 'coffee' ? 'var(--color-art-coffee)' : 'var(--color-art-amber)'"
      />
      <path
        d="M68 25q-7-8 0-17m16 17q-7-8 0-17"
        stroke="var(--color-art-outline)"
        fill="none"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path
        d="M45 94h72"
        stroke="var(--color-art-outline)"
        stroke-width="3"
        stroke-linecap="round"
      />
    } @else if (['cake', 'sandwich', 'half', 'pretzel', 'chocolate'].includes(kind())) {
      @if (kind() === 'cake') {
        <path d="m43 52 62-24 15 43-77 21z" fill="var(--color-art-bread)" />
        <path d="m43 66 73-22 4 12-77 23z" fill="var(--color-art-ceramic)" />
        <path d="m43 52 62-24 8 13-70 23z" fill="var(--color-art-icing)" />
        <circle cx="86" cy="33" r="7" fill="var(--color-art-berry)" />
      } @else if (kind() === 'pretzel') {
        <path
          d="M79 78c-17 30-60 1-41-22 20-23 42 13 61 24s38-17 22-29c-27-20-45 38-58 20S40 26 63 26s42 61 53 50"
          fill="none"
          stroke="var(--color-art-bread)"
          stroke-width="14"
          stroke-linecap="round"
        />
      } @else if (kind() === 'chocolate') {
        <path d="m43 38 66-9 10 54-66 10z" fill="var(--color-primary)" />
        <path d="m44 39 29-4 9 54-29 4z" fill="var(--color-accent)" />
        <path d="m77 35 27-4 5 24-28 4z" fill="var(--color-art-coffee)" />
        <path d="m83 38 17-2m-13 12 17-2" stroke="var(--color-art-bread)" stroke-width="2" />
      } @else {
        <path d="M36 58c0-47 89-47 89 0z" fill="var(--color-art-bread)" />
        <path d="M36 70h89v12c-15 17-75 17-89 0z" fill="var(--color-art-bread)" />
        <path
          d="M37 62h87"
          stroke="var(--color-art-leaf)"
          stroke-width="9"
          stroke-linecap="round"
        />
        <path
          d="m42 68 18 7 22-8 21 7 20-6"
          stroke="var(--color-art-cheese)"
          stroke-width="6"
          fill="none"
        />
        <path
          d="m63 29 5 9m15-13 1 11m14-7-4 10"
          stroke="var(--color-art-outline)"
          stroke-width="2"
        />
      }
    } @else {
      <path
        d="M68 10h24v27c0 9 17 13 17 28v29c0 9-58 9-58 0V65c0-15 17-19 17-28z"
        [attr.fill]="bottleColor()"
        stroke="var(--color-art-outline)"
        stroke-width="1.7"
      />
      <rect x="67" y="7" width="26" height="9" rx="3" fill="var(--color-primary)" />
      <path d="M59 60h42v27H59z" fill="var(--color-art-label)" />
      <circle cx="80" cy="73" r="10" [attr.fill]="bottleColor()" />
      <path
        d="m66 28-4 22m-4 8v29"
        stroke="var(--color-art-highlight)"
        stroke-width="4"
        stroke-linecap="round"
      />
    }
  </svg>`,
})
export class ProductArtComponent {
  kind = input('cola');
  label = input('Artikelillustration');
  /**
   * Wählt die zur Artikelillustration passende Farbe aus den Design-Tokens.
   * @returns CSS-Farbvariable für die dargestellte Getränkesorte.
   */
  bottleColor() {
    return ['orange', 'apple'].includes(this.kind())
      ? 'var(--color-art-orange)'
      : ['lemon', 'water'].includes(this.kind())
        ? 'var(--color-art-water)'
        : this.kind() === 'cola'
          ? 'var(--color-art-coffee)'
          : 'var(--color-art-amber)';
  }
}
