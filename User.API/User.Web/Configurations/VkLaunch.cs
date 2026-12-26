using Microsoft.AspNetCore.WebUtilities;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Users.Web.Configurations;

// VK authenticates the launch. The existing AskDate login still protects calendars and profiles.
internal sealed class VkLaunch(string? appId, string? secret, bool published)
{
    public bool Configured => PositiveId(appId) && !string.IsNullOrWhiteSpace(secret);
    public string? PublicAppId => Configured && published ? appId : null;

    private static bool PositiveId(string? value) =>
        long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number) &&
        number > 0 && value == number.ToString(CultureInfo.InvariantCulture);

    // https://dev.vk.ru/ru/development/launch/launch-params-sign
    public string? Verify(string? query, DateTimeOffset now)
    {
        if (!Configured || string.IsNullOrWhiteSpace(query) || query.Length > 8192) return null;
        var parameters = new SortedDictionary<string, string>(StringComparer.Ordinal);
        string? signature = null;
        foreach (var pair in new QueryStringEnumerable(query))
        {
            var key = pair.DecodeName().ToString();
            if (key == "sign")
            {
                if (signature != null) return null;
                signature = pair.DecodeValue().ToString();
            }
            else if (key.StartsWith("vk_", StringComparison.Ordinal))
            {
                if (key.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '_') ||
                    !parameters.TryAdd(key, pair.DecodeValue().ToString())) return null;
            }
        }

        if (signature is not { Length: 43 } ||
            parameters.GetValueOrDefault("vk_app_id") != appId ||
            !parameters.TryGetValue("vk_user_id", out var userId) || !PositiveId(userId) ||
            !long.TryParse(parameters.GetValueOrDefault("vk_ts"), NumberStyles.None, CultureInfo.InvariantCulture, out var timestamp) ||
            timestamp < now.AddMinutes(-10).ToUnixTimeSeconds() || timestamp > now.AddMinutes(1).ToUnixTimeSeconds())
            return null;

        var canonical = string.Join("&", parameters.Select(p => $"{p.Key}={Uri.EscapeDataString(p.Value)}"));
        var keyBytes = Encoding.UTF8.GetBytes(secret!);
        var expected = WebEncoders.Base64UrlEncode(HMACSHA256.HashData(keyBytes, Encoding.UTF8.GetBytes(canonical)));
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(signature)))
            return null;

        // Separate storage by verified VK account, including when several people share a WebView.
        // This opaque namespace grants no API access and does not expose a VK user ID.
        return WebEncoders.Base64UrlEncode(HMACSHA256.HashData(keyBytes,
            Encoding.UTF8.GetBytes($"askdate-vk-storage:{appId}:{userId}")));
    }
}
