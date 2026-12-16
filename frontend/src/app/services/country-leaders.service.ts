import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

declare global {
  interface Window {
    politikaConfig?: {
      apiUrl?: string;
    };
  }
}

export interface WikidataItem {
  id: string;
  name: string;
}

export interface PoliticalLeader {
  id: string;
  name: string;
  position: WikidataItem | null;
  politicalParties: WikidataItem[];
}

export interface CountryLeadersResponse {
  countryId: string;
  headsOfState: PoliticalLeader[];
  headsOfGovernment: PoliticalLeader[];
  legislatures: WikidataItem[];
  executiveBodies: WikidataItem[];
  source: string;
}

@Injectable({ providedIn: 'root' })
export class CountryLeadersService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl =
    window.politikaConfig?.apiUrl ?? 'https://localhost:7246/api/countries';

  getLeaders(wikidataId: string): Observable<CountryLeadersResponse> {
    return this.http.get<CountryLeadersResponse>(
      `${this.apiUrl}/${encodeURIComponent(wikidataId)}/leaders`,
    );
  }
}
