import type { Feature, FeatureCollection, Geometry } from 'geojson';

export interface CountryProperties {
  ADM0_A3?: string;
  WIKIDATAID?: string;
  NAME_FR?: string;
  NAME?: string;
  LABEL_X?: number;
  LABEL_Y?: number;
  NE_ID?: number | string;
}

export type CountryFeature = Feature<Geometry, CountryProperties>;
export type CountryCollection = FeatureCollection<Geometry, CountryProperties>;

export interface CountrySearchOption {
  code: string;
  wikidataId: string;
  name: string;
  feature: CountryFeature;
}
