# Politika

Interactive world map for exploring each country's current leadership and political institutions.

Click a country on the map or search by name to view its capital, legislature, executive body, head of state, head of government, and political party affiliations (sourced from Wikidata and Natural Earth).

> **Status:** Working MVP under active development.

![Politika demo](docs/demo.gif)

## Stack

- **Frontend:** Angular, TypeScript, MapLibre GL JS
- **Backend:** ASP.NET Core Web API (.NET 10), `IMemoryCache`, OpenAPI
- **Data:** Wikidata SPARQL API, Natural Earth GeoJSON

## Run locally

**Backend** (`https://localhost:7246`):
```bash
cd backend/Politika.Api/Politika.Api
dotnet run --launch-profile https
```

**Frontend** (`http://localhost:4200`):
```bash
cd frontend
npm install
npm start
```
