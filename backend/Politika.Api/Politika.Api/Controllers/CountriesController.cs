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
                Title = "Invalid country code",
                Detail = "The country code must be a three-letter ISO alpha-3 code."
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
                Title = "Data temporarily unavailable",
                Detail = "Wikidata is not responding right now. Please try again shortly."
            });
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Title = "The request timed out",
                Detail = "Wikidata took too long to respond. Please try again shortly."
            });
        }
    }
}
