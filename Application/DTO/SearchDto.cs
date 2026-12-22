using System.ComponentModel.DataAnnotations;

namespace AskDate.Application.DTO;

public sealed class SearchQuery
{
    [Required, MaxLength(160)]
    public string Query { get; set; } = "";

    [Required, RegularExpression("^(all|groups|events|comments)$")]
    public string Kind { get; set; } = "all";

    [Range(0, int.MaxValue)]
    public int Offset { get; set; }
    public int? CurrentGroupId { get; set; }
    public DateOnly? Today { get; set; }
}

public sealed record SearchHit(int GroupId, string GroupName, int? NoteId = null, string? Title = null,
    DateTime? Date = null, bool? IsAllDay = null, int? CommentId = null, string? Excerpt = null);

public sealed record SearchPage(List<SearchHit> Items, bool HasMore);

public sealed record SearchResults(SearchPage? Groups, SearchPage? Events, SearchPage? Comments);
