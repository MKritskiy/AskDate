using System.Globalization;
using AskDate.Application.Interfaces;

namespace AskDate.Application.Services;

public static class AvailabilityInput
{
    private const string DateFormat = "yyyy-MM-dd";
    private const string TimeFormat = "HH:mm";

    public static bool TryParseDates(List<string>? values, out List<DateOnly> dates, out string error)
    {
        dates = new List<DateOnly>();
        error = string.Empty;

        if (values is null || values.Count == 0)
        {
            error = "At least one date is required.";
            return false;
        }
        if (values.Count > IAvailabilityService.MaxDatesPerRequest)
        {
            error = $"At most {IAvailabilityService.MaxDatesPerRequest} dates per request.";
            return false;
        }

        foreach (var value in values)
        {
            if (!DateOnly.TryParseExact(value, DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                error = $"Invalid date \"{value}\". Expected {DateFormat}.";
                return false;
            }
            dates.Add(date);
        }
        return true;
    }

    // Both bounds make an interval; none makes a whole-day mark. An end of "24:00" or "23:59"
    // means "until the end of the day" (TimeOnly cannot express midnight).
    public static bool TryParseRange(string? start, string? end, out TimeOnly? from, out TimeOnly? to, out string error)
    {
        from = null;
        to = null;
        error = string.Empty;

        if (string.IsNullOrEmpty(start) && string.IsNullOrEmpty(end)) return true;

        if (!TimeOnly.TryParseExact(start, TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var startValue))
        {
            error = $"StartTime must be \"{TimeFormat}\"; EndTime must be \"{TimeFormat}\", \"24:00\" (until the end of the day) or omitted together with StartTime (whole day).";
            return false;
        }

        TimeOnly? endValue = null;
        if (!string.IsNullOrEmpty(end) && end != "24:00" && end != "23:59")
        {
            if (!TimeOnly.TryParseExact(end, TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            {
                error = $"EndTime must be \"{TimeFormat}\" or \"24:00\".";
                return false;
            }
            endValue = parsed;
        }

        if (endValue is not null && endValue.Value <= startValue)
        {
            error = "EndTime must be later than StartTime.";
            return false;
        }

        from = startValue;
        to = endValue;
        return true;
    }
}
