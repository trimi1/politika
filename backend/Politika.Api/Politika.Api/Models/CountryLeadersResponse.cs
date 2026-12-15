namespace Politika.Api.Models;

public sealed record PoliticalLeader(string Name, IReadOnlyList<string> PoliticalParties);

public sealed record CountryLeadersResponse(
    string CountryCode,
    IReadOnlyList<PoliticalLeader> HeadsOfState,
    IReadOnlyList<PoliticalLeader> HeadsOfGovernment,
    string Source);
