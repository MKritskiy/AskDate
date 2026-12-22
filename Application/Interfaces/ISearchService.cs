using AskDate.Application.DTO;

namespace AskDate.Application.Interfaces;

public interface ISearchService
{
    Task<SearchResults> SearchAsync(int profileId, SearchQuery query, CancellationToken cancellationToken);
}
