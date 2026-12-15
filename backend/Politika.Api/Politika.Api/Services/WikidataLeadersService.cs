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
        var cacheKey = $"wikidata-leaders-{countryCode}";
        if (cache.TryGetValue(cacheKey, out CountryLeadersResponse? cached) && cached is not null)
        {
            return cached;
        }

        // Natural Earth uses KOS, while Wikidata stores the same ISO-like code as XKX.
        var wikidataCountryCode = countryCode == "KOS" ? "XKX" : countryCode;
        var query = """
            SELECT DISTINCT ?role ?person ?personLabel ?partyLabel WHERE {
              ?country wdt:P298 "__COUNTRY_CODE__".
              {
                ?country wdt:P35 ?person.
                BIND("headOfState" AS ?role)
              } UNION {
                ?country wdt:P6 ?person.
                BIND("headOfGovernment" AS ?role)
              }
              OPTIONAL { ?person wdt:P102 ?party. }
              SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr". }
            }
            ORDER BY ?role ?personLabel ?partyLabel
            LIMIT 100
            """.Replace("__COUNTRY_CODE__", wikidataCountryCode, StringComparison.Ordinal);

        var requestUri = $"{Endpoint}?query={Uri.EscapeDataString(query)}&timeout=20s";
        using var response = await httpClient.GetAsync(requestUri, cancellationToken);
        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

        var stateLeaders = new Dictionary<string, LeaderBuilder>(StringComparer.Ordinal);
        var governmentLeaders = new Dictionary<string, LeaderBuilder>(StringComparer.Ordinal);
        var bindings = document.RootElement.GetProperty("results").GetProperty("bindings");

        foreach (var binding in bindings.EnumerateArray())
        {
            var role = ReadBinding(binding, "role");
            var personId = ReadBinding(binding, "person");
            var personName = ReadBinding(binding, "personLabel");
            if (role is null || personId is null)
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

            if (!leaders.TryGetValue(personId, out var leader))
            {
                leader = new LeaderBuilder(personName ?? "Nom indisponible");
                leaders.Add(personId, leader);
            }
            else if (personName is not null)
            {
                leader.Name = personName;
            }

            var partyName = ReadBinding(binding, "partyLabel");
            if (partyName is not null)
            {
                leader.PoliticalParties.Add(partyName);
            }
        }

        var result = new CountryLeadersResponse(
            countryCode,
            ToResponse(stateLeaders),
            ToResponse(governmentLeaders),
            "Wikidata");

        cache.Set(cacheKey, result, CacheDuration);
        return result;
    }

    private static string? ReadBinding(JsonElement row, string name)
    {
        return row.TryGetProperty(name, out var binding) &&
               binding.TryGetProperty("value", out var value)
            ? value.GetString()
            : null;
    }

    private static IReadOnlyList<PoliticalLeader> ToResponse(Dictionary<string, LeaderBuilder> leaders)
    {
        return leaders.Values
            .Select(leader => new PoliticalLeader(
                leader.Name,
                leader.PoliticalParties.Order(StringComparer.OrdinalIgnoreCase).ToArray()))
            .ToArray();
    }

    private sealed class LeaderBuilder(string name)
    {
        public string Name { get; set; } = name;
        public HashSet<string> PoliticalParties { get; } = new(StringComparer.OrdinalIgnoreCase);
    }
}
