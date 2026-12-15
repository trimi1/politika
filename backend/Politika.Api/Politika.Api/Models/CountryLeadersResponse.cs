namespace Politika.Api.Models;

public sealed record WikidataItem(string Id, string Name);

public sealed record PoliticalLeader(
    string Id,
    string Name,
    WikidataItem? Position,
    IReadOnlyList<WikidataItem> PoliticalParties);

public sealed record CountryLeadersResponse(
    string CountryCode,
    IReadOnlyList<PoliticalLeader> HeadsOfState,
    IReadOnlyList<PoliticalLeader> HeadsOfGovernment,
    IReadOnlyList<WikidataItem> Legislatures,
    IReadOnlyList<WikidataItem> ExecutiveBodies,
    string Source);
