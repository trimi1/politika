using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Politika.Api.Models;

namespace Politika.Api.Services;

public sealed class WikidataLeadersService(HttpClient httpClient, IMemoryCache cache)
{
    private const string Endpoint = "https://query-next.wikidata.org/sparql";
    private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(30);

    public async Task<CountryLeadersResponse> GetLeadersAsync(string countryCode, CancellationToken cancellationToken)
    {
        // Version the key so earlier empty KOS/XKX lookups cannot mask the corrected Kosovo query.
        var cacheKey = $"wikidata-leaders-v3-{countryCode}";
        if (cache.TryGetValue(cacheKey, out CountryLeadersResponse? cached) && cached is not null)
        {
            return cached;
        }

        // Natural Earth labels Kosovo KOS; the Wikidata item Q1246 does not expose XKX as its truthy P298.
        var countrySelector = countryCode == "KOS"
            ? "BIND(wd:Q1246 AS ?country)."
            : $"?country wdt:P298 \"{countryCode}\".";

        var query = """
            SELECT DISTINCT ?role ?person ?personLabel ?position ?positionLabel
                            ?party ?partyLabel ?institution ?institutionLabel WHERE {
              __COUNTRY_SELECTOR__
              {
                ?country wdt:P35 ?person.
                BIND("headOfState" AS ?role)
                OPTIONAL { ?country wdt:P1906 ?position. }
                OPTIONAL { ?person wdt:P102 ?party. }
              } UNION {
                ?country wdt:P6 ?person.
                BIND("headOfGovernment" AS ?role)
                OPTIONAL { ?country wdt:P1313 ?position. }
                OPTIONAL { ?person wdt:P102 ?party. }
              } UNION {
                ?country wdt:P194 ?institution.
                BIND("legislature" AS ?role)
              } UNION {
                ?country wdt:P208 ?institution.
                BIND("executive" AS ?role)
              }
              SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
            }
            ORDER BY ?role ?personLabel ?institutionLabel ?partyLabel
            LIMIT 200
            """.Replace("__COUNTRY_SELECTOR__", countrySelector, StringComparison.Ordinal);

        var requestUri = $"{Endpoint}?query={Uri.EscapeDataString(query)}&format=json&timeout=20s";
        using var request = new HttpRequestMessage(HttpMethod.Get, requestUri);
        request.Headers.Accept.ParseAdd("application/sparql-results+json");
        request.Headers.UserAgent.ParseAdd("Politika/0.1 (https://github.com/trimi1/politika)");
        using var response = await httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

        var stateLeaders = new Dictionary<string, LeaderBuilder>(StringComparer.Ordinal);
        var governmentLeaders = new Dictionary<string, LeaderBuilder>(StringComparer.Ordinal);
        var legislatures = new Dictionary<string, WikidataItem>(StringComparer.Ordinal);
        var executiveBodies = new Dictionary<string, WikidataItem>(StringComparer.Ordinal);
        var bindings = document.RootElement.GetProperty("results").GetProperty("bindings");

        foreach (var binding in bindings.EnumerateArray())
        {
            var role = ReadBinding(binding, "role");
            if (role is "legislature" or "executive")
            {
                var institution = ReadItem(binding, "institution", "institutionLabel");
                if (institution is not null)
                {
                    var institutions = role == "legislature" ? legislatures : executiveBodies;
                    institutions.TryAdd(institution.Id, institution);
                }
                continue;
            }

            var person = ReadItem(binding, "person", "personLabel");
            if (person is null)
            {
                continue;
            }

            var leaders = role switch
            {
                "headOfState" => stateLeaders,
                "headOfGovernment" => governmentLeaders,
                _ => null
            };
            if (leaders is null)
            {
                continue;
            }

            if (!leaders.TryGetValue(person.Id, out var leader))
            {
                leader = new LeaderBuilder(person);
                leaders.Add(person.Id, leader);
            }

            var position = ReadItem(binding, "position", "positionLabel");
            if (leader.Position is null && position is not null)
            {
                leader.Position = position;
            }

            var party = ReadItem(binding, "party", "partyLabel");
            if (party is not null)
            {
                leader.PoliticalParties.TryAdd(party.Id, party);
            }
        }

        var result = new CountryLeadersResponse(
            countryCode,
            ToResponse(stateLeaders),
            ToResponse(governmentLeaders),
            legislatures.Values.ToArray(),
            executiveBodies.Values.ToArray(),
            "Wikidata");

        if (stateLeaders.Count + governmentLeaders.Count + legislatures.Count + executiveBodies.Count > 0)
        {
            cache.Set(cacheKey, result, CacheDuration);
        }

        return result;
    }

    private static string? ReadBinding(JsonElement row, string name)
    {
        return row.TryGetProperty(name, out var binding) &&
               binding.TryGetProperty("value", out var value)
            ? value.GetString()
            : null;
    }

    private static WikidataItem? ReadItem(JsonElement row, string idName, string labelName)
    {
        var uri = ReadBinding(row, idName);
        if (uri is null)
        {
            return null;
        }

        var id = uri[(uri.LastIndexOf('/') + 1)..];
        var name = ReadBinding(row, labelName) ?? id;
        return new WikidataItem(id, name);
    }

    private static IReadOnlyList<PoliticalLeader> ToResponse(Dictionary<string, LeaderBuilder> leaders)
    {
        return leaders.Values
            .Select(leader => new PoliticalLeader(
                leader.Person.Id,
                leader.Person.Name,
                leader.Position,
                leader.PoliticalParties.Values.OrderBy(party => party.Name, StringComparer.OrdinalIgnoreCase).ToArray()))
            .ToArray();
    }

    private sealed class LeaderBuilder(WikidataItem person)
    {
        public WikidataItem Person { get; } = person;
        public WikidataItem? Position { get; set; }
        public Dictionary<string, WikidataItem> PoliticalParties { get; } = new(StringComparer.Ordinal);
    }
}
