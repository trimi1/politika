import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface PoliticalLeader {
  name: string;
  politicalParties: string[];
}

export interface CountryLeadersResponse {
  countryCode: string;
  headsOfState: PoliticalLeader[];
  headsOfGovernment: PoliticalLeader[];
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
