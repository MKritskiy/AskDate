using AskDate.Application.DTO;
using AskDate.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AskDate.Web.Controllers;

[ApiController, Authorize]
[Route("api/search")]
public sealed class SearchController(ISearchService search) : ControllerBase
{
    // Keep private search text out of URLs and proxy access logs.
    [HttpPost, ResponseCache(NoStore = true)]
    public async Task<ActionResult<SearchResults>> Post(SearchQuery query, CancellationToken cancellationToken)
    {
        if (query.Query.Contains('\0')) return BadRequest();
        return await search.SearchAsync(this.GetProfileId(), query, cancellationToken);
    }
}
