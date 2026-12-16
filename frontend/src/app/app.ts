import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject, signal } from '@angular/core';
import type { Map as MapLibreMap, Popup as MapLibrePopup } from 'maplibre-gl';
import { firstValueFrom } from 'rxjs';
import { CountrySidebarComponent } from './components/country-sidebar/country-sidebar.component';
import type { CountryCollection, CountryFeature, CountrySearchOption } from './models/country';
import { CountryLeadersService } from './services/country-leaders.service';
import type { CountryLeadersResponse, PoliticalLeader, WikidataItem } from './services/country-leaders.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  imports: [CountrySidebarComponent],
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('mapCanvas', { static: true })
  private mapCanvas!: ElementRef<HTMLDivElement>;

  protected readonly selectedCountry = signal<string | null>(null);
  protected readonly selectedCapital = signal<string | null>(null);
  protected readonly selectedLeaders = signal<CountryLeadersResponse | null>(null);
  protected readonly leadersLoading = signal(false);
  protected readonly leadersError = signal<string | null>(null);
  protected readonly sidebarCollapsed = signal(false);
  protected readonly mapReady = signal(false);

  private readonly countryLeadersService = inject(CountryLeadersService);
  protected countries: CountrySearchOption[] = [];
  private map: MapLibreMap | null = null;
  private popup: MapLibrePopup | null = null;
  private popupConstructor: typeof import('maplibre-gl').Popup | null = null;
  private selectedFeatureId: string | number | null = null;
  private leadersRequestVersion = 0;
  private capitals: Record<string, string> = {};

  async ngAfterViewInit(): Promise<void> {
    const [maplibre, countries, capitals] = await Promise.all([
      import('maplibre-gl'),
      this.loadCountryData(),
      this.loadCapitals(),
    ]);
    maplibre.setWorkerUrl(
      new URL('maplibre-gl-worker.mjs?v=2', document.baseURI).href,
    );

    if (countries) {
      this.countries = countries.features
        .filter((feature) => {
          const code = feature.properties.ADM0_A3;
          const wikidataId = feature.properties.WIKIDATAID;
          return !!code && /^[A-Z]{3}$/.test(code) && !!wikidataId && /^Q\d+$/.test(wikidataId) &&
            Number.isFinite(feature.properties.LABEL_X) && Number.isFinite(feature.properties.LABEL_Y);
        })
        .map((feature) => ({
          code: feature.properties.ADM0_A3!,
          wikidataId: feature.properties.WIKIDATAID!,
          name: feature.properties.NAME || feature.properties.NAME_FR || feature.properties.ADM0_A3!,
          feature,
        }));

    }
    this.capitals = capitals;

    const { Map, NavigationControl, FullscreenControl, Popup } = maplibre;
    this.popupConstructor = Popup;
    const map = new Map({
      container: this.mapCanvas.nativeElement,
      style: {
        version: 8,
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          countries: {
            type: 'geojson',
            data: countries ?? '/data/countries.geojson',
            promoteId: 'NE_ID',
          },
          countryLabels: {
            type: 'geojson',
            data: '/data/country-labels.geojson',
          },
        },
        layers: [
          {
            id: 'ocean',
            type: 'background',
            paint: { 'background-color': '#e8eef0' },
          },
          {
            id: 'country-fill',
            type: 'fill',
            source: 'countries',
            paint: {
              'fill-color': [
                'case',
                ['boolean', ['feature-state', 'selected'], false],
                '#b85f3d',
                '#f4f1e9',
              ],
              'fill-opacity': 1,
            },
          },
          {
            id: 'country-borders',
            type: 'line',
            source: 'countries',
            paint: {
              'line-color': '#9aa9a8',
              'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.45, 5, 1.1],
            },
          },
          {
            id: 'country-labels',
            type: 'symbol',
            source: 'countryLabels',
            layout: {
              'text-field': ['coalesce', ['get', 'NAME'], ['get', 'NAME_FR']],
              'text-font': ['Open Sans Regular'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 0, 9, 3, 12, 5, 14],
              'text-max-width': 8,
              'text-allow-overlap': false,
              'text-ignore-placement': false,
            },
            paint: {
              'text-color': '#28383a',
              'text-halo-color': '#f4f1e9',
              'text-halo-width': 1.2,
            },
          },
        ],
      },
      center: [0, 20],
      zoom: 1.15,
      minZoom: 1,
      maxZoom: 7,
      attributionControl: false,
    });

    this.map = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new FullscreenControl(), 'bottom-right');
    map.once('load', () => this.mapReady.set(true));

    map.on('click', 'country-fill', (event) => {
      const feature = event.features?.[0];
      if (feature) {
        this.selectCountryFeature(feature as unknown as CountryFeature, event.lngLat.toArray());
      }
    });

    map.on('click', (event) => {
      const countryFeatures = map.queryRenderedFeatures(event.point, {
        layers: ['country-fill'],
      });
      if (countryFeatures.length === 0) this.clearSelection();
    });
    map.on('mouseenter', 'country-fill', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'country-fill', () => {
      map.getCanvas().style.cursor = '';
    });
  }

  protected toggleSidebar(): void {
    this.sidebarCollapsed.update((collapsed) => !collapsed);
    window.setTimeout(() => this.map?.resize(), 240);
  }

  protected chooseCountry(country: CountrySearchOption): void {
    const properties = country.feature.properties;
    const anchor: [number, number] = [properties.LABEL_X!, properties.LABEL_Y!];
    const bounds = this.getCountryBounds(country.feature);
    this.map?.fitBounds(bounds, { padding: 64, maxZoom: 5.4, duration: 900 });
    this.selectCountryFeature(country.feature, anchor);
  }

  private async loadCountryData(): Promise<CountryCollection | null> {
    try {
      const response = await fetch('/data/countries.geojson');
      if (!response.ok) return null;
      return (await response.json()) as CountryCollection;
    } catch {
      return null;
    }
  }

  private async loadCapitals(): Promise<Record<string, string>> {
    try {
      const response = await fetch('/data/capitals.json');
      if (!response.ok) return {};
      return (await response.json()) as Record<string, string>;
    } catch {
      return {};
    }
  }

  private selectCountryFeature(feature: CountryFeature, anchor: [number, number]): void {
    const map = this.map;
    if (!map) return;
    const properties = feature.properties;
    const id = feature.id ?? properties.NE_ID;
    if (id === undefined || id === null) return;

    if (this.selectedFeatureId !== null) {
      map.setFeatureState({ source: 'countries', id: this.selectedFeatureId }, { selected: false });
    }
    this.popup?.remove();
    map.setFeatureState({ source: 'countries', id }, { selected: true });
    this.selectedFeatureId = id;

    const countryName = properties.NAME || properties.NAME_FR || 'Selected country';
    const countryCode = properties.ADM0_A3;
    const wikidataId = properties.WIKIDATAID;
    const capital = countryCode ? this.capitals[countryCode] : undefined;
    this.selectedCountry.set(countryName);
    this.selectedCapital.set(capital ?? null);
    this.selectedLeaders.set(null);
    this.leadersError.set(null);

    const popupContent = document.createElement('div');
    popupContent.className = 'politika-popup';

    const title = document.createElement('strong');
    title.className = 'politika-popup-country';
    title.textContent = countryName;

    const capitalLabel = document.createElement('span');
    capitalLabel.className = 'politika-popup-label';
    capitalLabel.textContent = 'CAPITAL';

    const capitalValue = document.createElement('strong');
    capitalValue.className = 'politika-popup-capital';
    capitalValue.textContent = capital ?? 'Information unavailable';

    const leadersContent = document.createElement('div');
    leadersContent.className = 'politika-leaders';
    leadersContent.textContent = 'Loading leaders…';

    popupContent.append(title, capitalLabel, capitalValue, leadersContent);
    const Popup = this.popupConstructor;
    if (!Popup) return;
    this.popup = new Popup({
      closeButton: true,
      closeOnClick: false,
      offset: 14,
      maxWidth: '320px',
      padding: { top: 18, right: 18, bottom: 18, left: 18 },
    })
      .setLngLat(anchor)
      .setDOMContent(popupContent)
      .addTo(map);

    const requestVersion = ++this.leadersRequestVersion;
    if (wikidataId && /^Q\d+$/.test(wikidataId)) {
      this.leadersLoading.set(true);
      void this.loadLeaders(wikidataId, leadersContent, requestVersion);
    } else {
      this.leadersLoading.set(false);
      this.leadersError.set('Leadership data is not available for this territory.');
      leadersContent.textContent = 'Leadership information unavailable.';
    }
  }
  private async loadLeaders(
    wikidataId: string,
    container: HTMLDivElement,
    requestVersion: number,
  ): Promise<void> {
    try {
      const response = await firstValueFrom(this.countryLeadersService.getLeaders(wikidataId));
      if (requestVersion !== this.leadersRequestVersion) return;
      this.selectedLeaders.set(response);
      this.renderLeaders(container, response);
      this.refreshPopupPosition(container);
    } catch {
      if (requestVersion === this.leadersRequestVersion) {
        const errorMessage = 'Leadership data is temporarily unavailable.';
        this.leadersError.set(errorMessage);
        container.textContent = errorMessage;
        this.refreshPopupPosition(container);
      }
    } finally {
      if (requestVersion === this.leadersRequestVersion) this.leadersLoading.set(false);
    }
  }

  private refreshPopupPosition(container: HTMLDivElement): void {
    const content = container.parentElement;
    if (content && this.popup?.isOpen()) this.popup.setDOMContent(content);
  }

  private renderLeaders(container: HTMLDivElement, response: CountryLeadersResponse): void {
    container.replaceChildren();
    this.appendWikidataItemGroup(container, 'LEGISLATURE', response.legislatures);
    this.appendWikidataItemGroup(container, 'EXECUTIVE', response.executiveBodies);
    this.appendLeaderGroup(container, 'HEAD OF STATE', response.headsOfState);
    this.appendLeaderGroup(container, 'HEAD OF GOVERNMENT', response.headsOfGovernment);

    const source = document.createElement('a');
    source.className = 'politika-data-source';
    source.href = 'https://www.wikidata.org/';
    source.target = '_blank';
    source.rel = 'noopener';
    source.textContent = `Source: ${response.source}`;
    container.append(source);
  }

  private appendLeaderGroup(
    container: HTMLDivElement,
    role: string,
    leaders: PoliticalLeader[],
  ): void {
    const group = document.createElement('section');
    group.className = 'politika-leader-group';

    const heading = document.createElement('span');
    heading.className = 'politika-popup-label';
    heading.textContent = role;
    group.append(heading);

    if (!leaders?.length) {
      const unavailable = document.createElement('span');
      unavailable.className = 'politika-leader-unavailable';
      unavailable.textContent = 'Information unavailable';
      group.append(unavailable);
    } else {
      for (const leader of leaders) {
        this.appendWikidataLink(group, leader, 'politika-leader-name');
        if (leader.position) this.appendWikidataLink(group, leader.position, 'politika-leader-position');
        if (leader.politicalParties.length > 0) {
          const parties = document.createElement('div');
          parties.className = 'politika-leader-party';
          parties.append('Party: ');
          leader.politicalParties.forEach((party, index) => {
            if (index > 0) parties.append(' · ');
            this.appendWikidataLink(parties, party, 'politika-data-source');
          });
          group.append(parties);
        } else {
          const party = document.createElement('span');
          party.className = 'politika-leader-party';
          party.textContent = 'Party not reported';
          group.append(party);
        }
      }
    }

    container.append(group);
  }

  private appendWikidataItemGroup(
    container: HTMLDivElement,
    title: string,
    items: WikidataItem[],
  ): void {
    const group = document.createElement('section');
    group.className = 'politika-leader-group';

    const heading = document.createElement('span');
    heading.className = 'politika-popup-label';
    heading.textContent = title;
    group.append(heading);

    if (items.length === 0) {
      const unavailable = document.createElement('span');
      unavailable.className = 'politika-leader-unavailable';
      unavailable.textContent = 'Information unavailable';
      group.append(unavailable);
    } else {
      items.forEach((item) => this.appendWikidataLink(group, item, 'politika-leader-name'));
    }

    container.append(group);
  }

  private appendWikidataLink(container: HTMLElement, item: WikidataItem, className: string): void {
    const link = document.createElement('a');
    link.className = className;
    link.href = `https://www.wikidata.org/wiki/${encodeURIComponent(item.id)}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = item.name;
    container.append(link);
  }

  private getCountryBounds(feature: CountryFeature): [[number, number], [number, number]] {
    const positions: [number, number][] = [];
    const visit = (coordinates: unknown): void => {
      if (!Array.isArray(coordinates)) return;
      if (typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
        positions.push([coordinates[0], coordinates[1]]);
        return;
      }
      for (const child of coordinates) visit(child);
    };

    if ('coordinates' in feature.geometry) visit(feature.geometry.coordinates);
    if (positions.length === 0) {
      const x = feature.properties.LABEL_X ?? 0;
      const y = feature.properties.LABEL_Y ?? 0;
      return [[x - 1, y - 1], [x + 1, y + 1]];
    }

    const latitudes = positions.map((position) => position[1]);
    const longitudes = positions
      .map(([longitude]) => ((longitude % 360) + 360) % 360)
      .sort((left, right) => left - right);
    let largestGap = -1;
    let gapIndex = 0;
    for (let index = 0; index < longitudes.length; index++) {
      const current = longitudes[index];
      const next = index === longitudes.length - 1 ? longitudes[0] + 360 : longitudes[index + 1];
      const gap = next - current;
      if (gap > largestGap) {
        largestGap = gap;
        gapIndex = index;
      }
    }

    const start = longitudes[(gapIndex + 1) % longitudes.length];
    const span = Math.max(0.1, 360 - largestGap);
    const west = start > 180 ? start - 360 : start;
    const east = west + span;
    return [[west, Math.min(...latitudes)], [east, Math.max(...latitudes)]];
  }

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
  }

  private clearSelection(): void {
    this.leadersRequestVersion++;
    if (this.map && this.selectedFeatureId !== null) {
      this.map.setFeatureState({ source: 'countries', id: this.selectedFeatureId }, { selected: false });
    }

    this.selectedFeatureId = null;
    this.popup?.remove();
    this.popup = null;
    this.selectedCountry.set(null);
    this.selectedCapital.set(null);
    this.selectedLeaders.set(null);
    this.leadersLoading.set(false);
    this.leadersError.set(null);
  }

  ngOnDestroy(): void {
    this.leadersRequestVersion++;
    this.popup?.remove();
    this.map?.remove();
  }
}
