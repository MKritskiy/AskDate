using AskDate.Application.DTO;
using AskDate.Application.Interfaces;
using AskDate.Infra.Data;
using Microsoft.EntityFrameworkCore;

namespace AskDate.Infra.Services;

public sealed class SearchService(ApplicationDbContext db) : ISearchService
{
    private const int PageSize = 6;

    public async Task<SearchResults> SearchAsync(int profileId, SearchQuery query, CancellationToken cancellationToken)
    {
        var words = Normalize(query.Query).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var phrase = string.Join(' ', words);
        var terms = words.Distinct().ToArray();
        var today = query.Today?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) ?? DateTime.UtcNow.Date;
        SearchPage? groups = null, events = null, comments = null;

        // Membership stays in each SQL query, including requests for subsequent pages.
        // The current group is only a ranking hint, never a source of authority.
        var mine = db.Groups.AsNoTracking().Where(g => g.Participants.Any(p => p.ProfileId == profileId));
        var notes = from g in mine
                    from n in g.Notes
                    select new { Group = g, Note = n };

        if (query.Kind is "all" or "groups")
        {
            var matches = mine.Select(g => new { Group = g, Text = g.Name.ToLower().Replace("ё", "е") });
            foreach (var term in terms)
                matches = matches.Where(m => m.Text.Contains(term));

            groups = await Page(matches
                .OrderByDescending(m => m.Text == phrase)
                .ThenByDescending(m => m.Text.StartsWith(phrase))
                .ThenByDescending(m => m.Group.Id == query.CurrentGroupId)
                .ThenBy(m => m.Text).ThenBy(m => m.Group.Id)
                .Select(m => new SearchHit(m.Group.Id!.Value, m.Group.Name, null, null, null, null, null, null)));
        }

        if (query.Kind is "all" or "events")
        {
            var matches = notes.Where(m => m.Note.Title != null)
                .Select(m => new { m.Group, m.Note, Text = m.Note.Title!.ToLower().Replace("ё", "е") });
            foreach (var term in terms)
                matches = matches.Where(m => m.Text.Contains(term));

            // One result per series and title. Renamed occurrences stay discoverable.
            var representatives = matches
                .GroupBy(m => new { Series = m.Note.ParentNoteId ?? m.Note.Id, m.Note.Title })
                .Select(series => series.OrderBy(m => m.Note.Date < today)
                    .ThenBy(m => m.Note.Date >= today ? m.Note.Date : today)
                    .ThenByDescending(m => m.Note.Date).ThenBy(m => m.Note.Id)
                    .Select(m => m.Note.Id).First());

            events = await Page(matches.Where(m => representatives.Contains(m.Note.Id))
                .OrderByDescending(m => m.Text == phrase)
                .ThenByDescending(m => m.Text.StartsWith(phrase))
                .ThenByDescending(m => m.Group.Id == query.CurrentGroupId)
                .ThenBy(m => m.Note.Date < today)
                .ThenBy(m => m.Note.Date >= today ? m.Note.Date : today)
                .ThenByDescending(m => m.Note.Date).ThenBy(m => m.Note.Id)
                .Select(m => new SearchHit(m.Group.Id!.Value, m.Group.Name, m.Note.Id, m.Note.Title,
                    m.Note.Date, m.Note.IsAllDay, null, null)));
        }

        if (query.Kind is "all" or "comments")
        {
            var matches = from m in notes
                          from c in m.Note.Comments
                          select new { m.Group, m.Note, Comment = c, Text = c.Content.ToLower().Replace("ё", "е") };
            foreach (var term in terms)
                matches = matches.Where(m => m.Text.Contains(term));

            comments = await Page(matches
                .OrderByDescending(m => m.Text == phrase)
                .ThenByDescending(m => m.Text.Contains(phrase))
                .ThenByDescending(m => m.Group.Id == query.CurrentGroupId)
                .ThenByDescending(m => m.Comment.Created).ThenByDescending(m => m.Comment.Id)
                .Select(m => new SearchHit(m.Group.Id!.Value, m.Group.Name, m.Note.Id, m.Note.Title,
                    m.Note.Date, m.Note.IsAllDay, m.Comment.Id, m.Comment.Content)));
        }

        return new SearchResults(groups, events, comments);

        async Task<SearchPage> Page(IQueryable<SearchHit> source)
        {
            var rows = await source.Skip(query.Offset).Take(PageSize + 1).ToListAsync(cancellationToken);
            var items = rows.Take(PageSize).Select(hit => hit with
            {
                GroupName = Preview(hit.GroupName, terms[0]),
                Title = hit.Title == null ? null : Preview(hit.Title, terms[0]),
                Excerpt = hit.Excerpt == null ? null : Preview(hit.Excerpt, terms[0])
            }).ToList();
            return new SearchPage(items, rows.Count > PageSize);
        }
    }

    private static string Normalize(string value) => value.ToLowerInvariant().Replace('ё', 'е');

    private static string Preview(string text, string term)
    {
        const int length = 200;
        if (text.Length <= length) return text;
        var index = Normalize(text).IndexOf(term, StringComparison.Ordinal);
        var start = Math.Clamp(index - 32, 0, text.Length - length);
        var end = start + length;
        if (char.IsLowSurrogate(text[start])) start--;
        if (end < text.Length && char.IsLowSurrogate(text[end])) end++;
        return (start > 0 ? "…" : "") + text[start..end] + (end < text.Length ? "…" : "");
    }
}
