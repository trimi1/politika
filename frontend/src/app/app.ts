import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject, signal } from '@angular/core';
import type { Map as MapLibreMap, Popup as MapLibrePopup } from 'maplibre-gl';
import { firstValueFrom } from 'rxjs';
import { CountryLeadersService } from './services/country-leaders.service';
import type { CountryLeadersResponse, PoliticalLeader } from './services/country-leaders.service';

interface CountryProperties {
  ADM0_A3?: string;
  NAME_FR?: string;
  NAME?: string;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements AfterViewInit, OnDestroy {
  @ViewChild('mapCanvas', { static: true })
  private mapCanvas!: ElementRef<HTMLDivElement>;

  protected readonly selectedCountry = signal<string | null>(null);
  protected readonly selectedCapital = signal<string | null>(null);

  private readonly countryLeadersService = inject(CountryLeadersService);
  private map: MapLibreMap | null = null;
  private popup: MapLibrePopup | null = null;
  private selectedFeatureId: string | number | null = null;
  private leadersRequestVersion = 0;

  async ngAfterViewInit(): Promise<void> {
    const capitalsPromise: Promise<Record<string, string>> = fetch('/data/capitals.json')
      .then(async (response) => {
        if (!response.ok) return {};
        return (await response.json()) as Record<string, string>;
      })
      .catch((): Record<string, string> => ({}));
    const [maplibre, capitals] = await Promise.all([
      import('maplibre-gl'),
      capitalsPromise,
    ]);
    maplibre.setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).href);
    const { Map, NavigationControl, Popup } = maplibre;

    const map = new Map({
      container: this.mapCanvas.nativeElement,
      style: {
        version: 8,
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          countries: {
            type: 'geojson',
            data: '/data/countries.geojson',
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
              'text-field': ['coalesce', ['get', 'NAME_FR'], ['get', 'NAME']],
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
      maxZoom: 6,
      attributionControl: { compact: true },
    });

    this.map = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

    map.on('click', 'country-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const id = feature.id;
      if (id === undefined || id === null) return;

      if (this.selectedFeatureId !== null) {
        map.setFeatureState(
          { source: 'countries', id: this.selectedFeatureId },
          { selected: false },
        );
      }

      map.setFeatureState({ source: 'countries', id }, { selected: true });
      this.selectedFeatureId = id;

      const properties = feature.properties as CountryProperties | undefined;
      const countryName = properties?.NAME_FR || properties?.NAME || 'Pays sélectionné';
      const capital = properties?.ADM0_A3 ? capitals[properties.ADM0_A3] : undefined;
      this.selectedCountry.set(countryName);
      this.selectedCapital.set(capital ?? null);

      const popupContent = document.createElement('div');
      popupContent.className = 'politika-popup';

      const title = document.createElement('strong');
      title.className = 'politika-popup-country';
      title.textContent = countryName;

      const capitalLabel = document.createElement('span');
      capitalLabel.className = 'politika-popup-label';
      capitalLabel.textContent = 'CAPITALE';

      const capitalValue = document.createElement('strong');
      capitalValue.className = 'politika-popup-capital';
      capitalValue.textContent = capital ?? 'Information indisponible';

      const leadersContent = document.createElement('div');
      leadersContent.className = 'politika-leaders';
      leadersContent.textContent = 'Chargement des dirigeants…';

      popupContent.append(title, capitalLabel, capitalValue, leadersContent);
      this.popup?.remove();
      this.popup = new Popup({ closeButton: true, closeOnClick: false, offset: 14, maxWidth: '320px' })
        .setLngLat(event.lngLat)
        .setDOMContent(popupContent)
        .addTo(map);

      const requestVersion = ++this.leadersRequestVersion;
      const countryCode = properties?.ADM0_A3;
      if (countryCode && /^[A-Z]{3}$/.test(countryCode)) {
        void this.loadLeaders(countryCode, leadersContent, requestVersion);
      } else {
        leadersContent.textContent = 'Informations sur les dirigeants indisponibles.';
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

  private async loadLeaders(
    countryCode: string,
    container: HTMLDivElement,
    requestVersion: number,
  ): Promise<void> {
    try {
      const response = await firstValueFrom(this.countryLeadersService.getLeaders(countryCode));
      if (requestVersion !== this.leadersRequestVersion) return;
      this.renderLeaders(container, response);
    } catch {
      if (requestVersion === this.leadersRequestVersion) {
        container.textContent = 'Données des dirigeants temporairement indisponibles.';
      }
    }
  }

  private renderLeaders(container: HTMLDivElement, response: CountryLeadersResponse): void {
    container.replaceChildren();
    this.appendLeaderGroup(container, 'CHEF DE L’ÉTAT', response.headsOfState);
    this.appendLeaderGroup(container, 'CHEF DU GOUVERNEMENT', response.headsOfGovernment);

    const source = document.createElement('a');
    source.className = 'politika-data-source';
    source.href = 'https://www.wikidata.org/';
    source.target = '_blank';
    source.rel = 'noopener';
    source.textContent = `Source : ${response.source}`;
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
      unavailable.textContent = 'Information indisponible';
      group.append(unavailable);
    } else {
      for (const leader of leaders) {
        const name = document.createElement('strong');
        name.className = 'politika-leader-name';
        name.textContent = leader.name;
        group.append(name);

        const party = document.createElement('span');
        party.className = 'politika-leader-party';
        party.textContent = leader.politicalParties.length
          ? `Affiliation(s) indiquée(s) : ${leader.politicalParties.join(' · ')}`
          : 'Parti non renseigné';
        group.append(party);
      }
    }

    container.append(group);
  }

  private clearSelection(): void {
    this.leadersRequestVersion++;
    if (this.map && this.selectedFeatureId !== null) {
      this.map.setFeatureState(
        { source: 'countries', id: this.selectedFeatureId },
        { selected: false },
      );
    }

    this.selectedFeatureId = null;
    this.popup?.remove();
    this.popup = null;
    this.selectedCountry.set(null);
    this.selectedCapital.set(null);
  }

  ngOnDestroy(): void {
    this.leadersRequestVersion++;
    this.popup?.remove();
    this.map?.remove();
  }
}
