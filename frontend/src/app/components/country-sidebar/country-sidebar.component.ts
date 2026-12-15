import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, signal } from '@angular/core';
import type { CountryLeadersResponse } from '../../services/country-leaders.service';
import type { CountrySearchOption } from '../../models/country';

@Component({
  selector: 'app-country-sidebar',
  standalone: true,
  templateUrl: './country-sidebar.component.html',
})
export class CountrySidebarComponent implements OnChanges {
  @Input() countries: CountrySearchOption[] = [];
  @Input() mapReady = false;
  @Input() collapsed = false;
  @Input() selectedCountry: string | null = null;
  @Input() selectedCapital: string | null = null;
  @Input() selectedLeaders: CountryLeadersResponse | null = null;
  @Input() leadersLoading = false;
  @Input() leadersError: string | null = null;

  @Output() countryRequested = new EventEmitter<CountrySearchOption>();
  @Output() collapseRequested = new EventEmitter<void>();

  protected readonly searchText = signal('');
  protected readonly searchSuggestions = signal<CountrySearchOption[]>([]);
  protected readonly activeSuggestionIndex = signal(-1);
  protected readonly searchError = signal<string | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedCountry'] && this.selectedCountry) {
      this.searchText.set(this.selectedCountry);
      this.searchError.set(null);
      this.closeSuggestions();
    }
  }

  protected handleSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchText.set(value);
    this.searchError.set(null);
    this.refreshSearchSuggestions(value);
  }

  protected handleSearchKeydown(event: KeyboardEvent): void {
    const suggestions = this.searchSuggestions();
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      this.activeSuggestionIndex.update((index) => (index + 1) % suggestions.length);
      this.scrollActiveSuggestionIntoView();
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      this.activeSuggestionIndex.update((index) => index <= 0 ? suggestions.length - 1 : index - 1);
      this.scrollActiveSuggestionIntoView();
    } else if (event.key === 'Enter' && this.activeSuggestionIndex() >= 0) {
      event.preventDefault();
      const country = suggestions[this.activeSuggestionIndex()];
      if (country) this.chooseCountry(country);
    } else if (event.key === 'Escape' && suggestions.length > 0) {
      event.preventDefault();
      this.closeSuggestions();
    }
  }

  protected handleSearchFocus(): void {
    this.refreshSearchSuggestions(this.searchText());
  }

  protected handleSearchFocusOut(event: FocusEvent): void {
    const form = (event.target as HTMLElement).closest('.search-form');
    if (event.relatedTarget instanceof Node && form?.contains(event.relatedTarget)) return;
    this.closeSuggestions();
  }

  protected submitSearch(event: Event): void {
    event.preventDefault();
    const queryText = this.searchText().trim();
    const query = this.normalize(queryText);

    if (!queryText) {
      this.searchError.set('Saisissez le nom d’un pays à rechercher.');
      this.closeSuggestions();
      return;
    }
    if (query.length < 2) {
      this.searchError.set('Saisissez au moins deux lettres pour rechercher un pays.');
      this.closeSuggestions();
      return;
    }

    const matches = this.countries.filter((country) => this.normalize(country.name).includes(query));
    const exactMatch = matches.find((country) => this.normalize(country.name) === query);
    if (exactMatch) {
      this.chooseCountry(exactMatch);
    } else if (matches.length === 1) {
      this.chooseCountry(matches[0]);
    } else if (matches.length > 1) {
      this.searchSuggestions.set(matches.slice(0, 8));
      this.searchError.set('Plusieurs pays correspondent. Choisissez une proposition dans la liste.');
    } else {
      this.searchError.set(`Aucun pays trouvé pour « ${queryText} ». Vérifiez l’orthographe.`);
      this.closeSuggestions();
    }
  }

  protected chooseCountry(country: CountrySearchOption): void {
    this.searchText.set(country.name);
    this.searchError.set(null);
    this.closeSuggestions();
    this.countryRequested.emit(country);
  }

  private refreshSearchSuggestions(value: string): void {
    const query = this.normalize(value);
    if (query.length < 2) {
      this.closeSuggestions();
      return;
    }

    const suggestions = this.countries
      .filter((country) => this.normalize(country.name).includes(query))
      .sort((left, right) => {
        const leftStartsWith = this.normalize(left.name).startsWith(query);
        const rightStartsWith = this.normalize(right.name).startsWith(query);
        return Number(rightStartsWith) - Number(leftStartsWith) || left.name.localeCompare(right.name, 'fr');
      })
      .slice(0, 8);

    this.searchSuggestions.set(suggestions);
    this.activeSuggestionIndex.set(-1);
    if (suggestions.length === 0) {
      this.searchError.set('Aucun pays ne correspond. Vérifiez l’orthographe ou essayez un autre nom.');
    }
  }

  private closeSuggestions(): void {
    this.searchSuggestions.set([]);
    this.activeSuggestionIndex.set(-1);
  }

  private scrollActiveSuggestionIntoView(): void {
    requestAnimationFrame(() => {
      document.getElementById(`country-suggestion-${this.activeSuggestionIndex()}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
  }
}
