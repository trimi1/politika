import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import type { Map as MapLibreMap, Popup as MapLibrePopup } from 'maplibre-gl';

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

  private map: MapLibreMap | null = null;
  private popup: MapLibrePopup | null = null;
  private selectedFeatureId: string | number | null = null;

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

      const label = document.createElement('span');
      label.className = 'politika-popup-label';
      label.textContent = 'CAPITALE';

      const value = document.createElement('strong');
      value.className = 'politika-popup-capital';
      value.textContent = capital ?? 'Information indisponible';

      popupContent.append(title, label, value);
      this.popup?.remove();
      this.popup = new Popup({ closeButton: true, closeOnClick: false, offset: 14, maxWidth: '280px' })
        .setLngLat(event.lngLat)
        .setDOMContent(popupContent)
        .addTo(map);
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

  private clearSelection(): void {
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
    this.popup?.remove();
    this.map?.remove();
  }
}


