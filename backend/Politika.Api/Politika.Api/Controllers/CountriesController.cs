using Microsoft.AspNetCore.Mvc;
using Politika.Api.Models;
using Politika.Api.Services;

namespace Politika.Api.Controllers;

[ApiController]
[Route("api/countries")]
public sealed class CountriesController(WikidataLeadersService wikidataLeadersService) : ControllerBase
{
    [HttpGet("{countryCode}/leaders")]
    [ProducesResponseType<CountryLeadersResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<CountryLeadersResponse>> GetLeaders(
        string countryCode,
        CancellationToken cancellationToken)
    {
        countryCode = countryCode.ToUpperInvariant();
        if (countryCode.Length != 3 || countryCode.Any(character => character is < 'A' or > 'Z'))
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Code pays invalide",
                Detail = "Le code pays doit être un code ISO alpha-3 de trois lettres."
            });
        }

        try
        {
            return Ok(await wikidataLeadersService.GetLeadersAsync(countryCode, cancellationToken));
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Title = "Données temporairement indisponibles",
                Detail = "Wikidata ne répond pas pour le moment. Réessayez dans quelques instants."
            });
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Title = "La recherche a expiré",
                Detail = "Wikidata a mis trop de temps à répondre. Réessayez dans quelques instants."
            });
        }
    }
}
