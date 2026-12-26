using Users.Application.Interfaces;

namespace Users.Web.Configurations;

internal static class SessionDeviceInfo
{
    // Display hints only. Never persist raw request headers or use them to grant access.
    public static SessionDevice FromRequest(HttpRequest request)
    {
        var ua = request.Headers.UserAgent.ToString();
        bool Has(string value) => ua.Contains(value, StringComparison.OrdinalIgnoreCase);
        var client = request.Headers["X-AskDate-Client"] == "telegram" ? "Telegram"
            : request.Headers["X-AskDate-Client"] == "vk" ? "VK"
            : Has("Edg") ? "Edge" : Has("OPR/") ? "Opera" : Has("YaBrowser/") ? "Yandex Browser"
            : Has("Firefox/") || Has("FxiOS/") ? "Firefox" : Has("Chrome/") || Has("CriOS/") ? "Chrome"
            : Has("Safari/") ? "Safari" : "";
        var platform = Has("Android") ? "Android" : Has("iPhone") ? "iPhone" : Has("iPad") ? "iPad"
            : Has("Windows") ? "Windows" : Has("Macintosh") ? "macOS" : Has("Linux") ? "Linux" : "";
        return new SessionDevice(string.Join(" · ", new[] { client, platform }.Where(s => s.Length > 0)));
    }
}
