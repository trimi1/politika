using Microsoft.AspNetCore.Mvc;
using Politika.Api.Models;
using Politika.Api.Services;

namespace Politika.Api.Controllers;

[ApiController]
[Route("api/countries")]
public sealed class CountriesController(WikidataLeadersService wikidataLeadersService) : ControllerBase
{
    [HttpGet("{wikidataId}/leaders")]
    [ProducesResponseType<CountryLeadersResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<CountryLeadersResponse>> GetLeaders(
        string wikidataId,
        CancellationToken cancellationToken)
    {
        wikidataId = wikidataId.ToUpperInvariant();
        if (wikidataId.Length < 2 || wikidataId[0] != 'Q' || !wikidataId[1..].All(char.IsAsciiDigit))
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Invalid Wikidata ID",
                Detail = "The country identifier must be a Wikidata item ID such as Q142."
            });
        }

        try
        {
            return Ok(await wikidataLeadersService.GetLeadersAsync(wikidataId, cancellationToken));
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
