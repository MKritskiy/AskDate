using System.ComponentModel;
using AskDate.Application.DTO;
using AskDate.Application.Interfaces;
using AskDate.Application.Services;
using AskDate.Domain.Entities;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace AskDate.Web.Mcp;

[McpServerToolType]
public sealed class AvailabilityTools(IHttpContextAccessor http, IAvailabilityService availability)
{
    private const string Dates = "1 to 366 local dates, YYYY-MM-DD.";
    private const string Type = "Exactly 'free' or 'busy'.";
    private const string Start = "Local HH:mm. Omit both times for entire days.";
    private const string End = "Exclusive local HH:mm, or 24:00 for the end of day. Required with startTime.";

    private AgentScope Scope => http.HttpContext?.Features.Get<AgentScope>()
        ?? throw new McpException("Missing group access.");

    [McpServerTool(Name = "get_availability", ReadOnly = true, OpenWorld = false)]
    [Description("Read the key owner's free/busy marks on the selected dates in the linked group. Unmarked time is unknown unless unmarkedDaysFree is true.")]
    public async Task<object> Get([Description(Dates)] List<string> dates)
    {
        var scope = Scope;
        var marks = await availability.GetOwnAsync(scope.GroupId, scope.ProfileId, ParseDates(dates).ToArray());
        return Result(scope, marks);
    }

    [McpServerTool(Name = "set_availability", Idempotent = true, Destructive = true, OpenWorld = false)]
    [Description("Set the key owner's free or busy time in the linked group. Replaces overlapping marks only within the given dates and interval. Returns the resulting marks.")]
    public Task<object> Set([Description(Dates)] List<string> dates, [Description(Type)] string type,
        [Description(Start)] string? startTime = null, [Description(End)] string? endTime = null) =>
        Change(dates, type, startTime, endTime, erase: false);

    [McpServerTool(Name = "erase_availability", Idempotent = true, Destructive = true, OpenWorld = false)]
    [Description("Erase only the specified type of the key owner's marks in the linked group on the given dates and interval. Does not mark the opposite type.")]
    public Task<object> Erase([Description(Dates)] List<string> dates, [Description(Type)] string type,
        [Description(Start)] string? startTime = null, [Description(End)] string? endTime = null) =>
        Change(dates, type, startTime, endTime, erase: true);

    private async Task<object> Change(List<string> dates, string type, string? startTime, string? endTime, bool erase)
    {
        var scope = Scope;
        var kind = type switch
        {
            "free" => AvailabilityType.Free,
            "busy" => AvailabilityType.Busy,
            _ => throw new McpException(Type)
        };
        if (startTime == "" || endTime == "" || (startTime == null) != (endTime == null))
            throw new McpException("Provide both times or omit both.");
        if (!AvailabilityInput.TryParseRange(startTime, endTime, out var start, out var end, out var error))
            throw new McpException(error);
        var marks = await availability.SetAsync(scope.GroupId, scope.ProfileId, ParseDates(dates), kind,
            start, end, null, erase);
        return Result(scope, marks);
    }

    private static List<DateOnly> ParseDates(List<string> values) =>
        AvailabilityInput.TryParseDates(values, out var dates, out var error) ? dates : throw new McpException(error);

    private static object Result(AgentScope scope, List<AvailabilityMarkDto> marks) => new
    {
        scope.GroupName, scope.UnmarkedDaysFree,
        marks = marks.Select(m => new
        {
            m.Date, type = m.Type == AvailabilityType.Free ? "free" : "busy", m.StartTime, m.EndTime
        })
    };
}
