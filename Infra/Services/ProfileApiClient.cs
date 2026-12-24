using System.Net.Http.Json;
using AskDate.Application.Interfaces;
using Infrastructure.Profiles;
using System.Text.Json;

namespace AskDate.Infra.Services;

public class ProfileApiClient(HttpClient httpClient, ProfileLookupKey lookupKey, ILogger<ProfileApiClient> logger) : IProfileApiClient
{
    public async Task<Dictionary<int, string>> GetProfileNamesAsync(IEnumerable<int> profileIds)
    {
        var names = new Dictionary<int, string>();
        var ids = profileIds.Where(id => id > 0).Distinct().ToArray();
        if (ids.Length == 0) return names;
        if (lookupKey.Value == null)
        {
            logger.LogWarning("Profile lookup unavailable. Configure Internal__ApiKey on askdate.web and users.web");
            return names;
        }

        // Keep the request line bounded even for members of many groups.
        try
        {
            foreach (var batch in ids.Chunk(128))
            {
                var query = string.Join("&", batch.Select(id => $"ids={id}"));
                using var request = new HttpRequestMessage(HttpMethod.Get, $"http://users.web:8080/api/Profile/profiles?{query}");
                request.Headers.Add(ProfileLookupKey.Header, lookupKey.Value);
                using var response = await httpClient.SendAsync(request);
                if (!response.IsSuccessStatusCode)
                {
                    logger.LogWarning("Profile lookup returned HTTP {Status}. For 401 check Internal__ApiKey on both services",
                        (int)response.StatusCode);
                    break;
                }

                var profiles = await response.Content.ReadFromJsonAsync<List<ProfileResponse>>();
                foreach (var profile in profiles ?? [])
                    names[profile.Id] = $"{profile.FirstName} {profile.LastName}".Trim();
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or FormatException)
        {
            logger.LogWarning("Profile lookup failed ({Reason})", ex.GetType().Name);
        }
        return names;
    }

    private class ProfileResponse { public int Id { get; set; } public string FirstName { get; set; } = ""; public string LastName { get; set; } = ""; }
}
