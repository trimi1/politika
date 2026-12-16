# Politika

Interactive world map for exploring each country's current leadership and political institutions.

Click a country on the map or search by name to view its capital, legislature, executive body, head of state, head of government, and political party affiliations (sourced from Wikidata and Natural Earth).

> **Status:** Working MVP under active development.

![Politika demo](docs/demo.gif)

## Stack

- **Frontend:** Angular, TypeScript, MapLibre GL JS
- **Backend:** ASP.NET Core Web API (.NET 10), `IMemoryCache`, OpenAPI
- **Data:** Wikidata SPARQL API, Natural Earth GeoJSON

## Run with Docker

Docker Compose builds and runs the frontend and backend as two separate containers. No database is required at this stage.

From the repository root:

```bash
docker compose build
docker compose up -d
```

Or build and start both services in one command:

```bash
docker compose up --build -d
```

Open the frontend at <http://localhost:4200>. The API listens at <http://localhost:8080>; its OpenAPI document is available at <http://localhost:8080/openapi/v1.json>.

Useful commands:

```bash
docker compose ps                 # Show the running containers
docker compose logs -f            # Follow logs from both services
docker compose down               # Stop and remove the containers and network
```

### What the Docker files do

- `backend/Politika.Api/Dockerfile` publishes the .NET 10 API with the .NET SDK image, then runs the published app in the smaller ASP.NET runtime image on port 8080.
- `frontend/Dockerfile` installs the locked npm dependencies, builds Angular for production, then serves the static files with Nginx. Nginx also serves MapLibre's `.mjs` worker with the JavaScript MIME type it requires.
- `compose.yaml` builds both images and starts the `api` and `frontend` services together. The ports are bound to this computer only: frontend `4200`, API `8080`.
- The frontend reads its API base URL from `config.js`, generated when its container starts from `POLITIKA_API_URL`. Compose sets it to `http://localhost:8080/api/countries`, which is the address the browser uses to reach the API.

To rebuild after changing code, run `docker compose up --build -d` again. The images are named `politika-frontend` and `politika-api`.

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
