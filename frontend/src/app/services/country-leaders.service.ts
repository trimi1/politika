import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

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
  countryCode: string;
  headsOfState: PoliticalLeader[];
  headsOfGovernment: PoliticalLeader[];
  legislatures: WikidataItem[];
  executiveBodies: WikidataItem[];
  source: string;
}

@Injectable({ providedIn: 'root' })
export class CountryLeadersService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://localhost:7246/api/countries';

  getLeaders(countryCode: string): Observable<CountryLeadersResponse> {
    return this.http.get<CountryLeadersResponse>(
      `${this.apiUrl}/${encodeURIComponent(countryCode)}/leaders`,
    );
  }
}
