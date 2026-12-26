using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.JsonWebTokens;
using System.Net;
using System.Net.Http.Headers;

namespace AskDate.Web.Services;

// A valid signature alone cannot tell the calendar that the account owner ended a session.
internal static class SessionValidator
{
    internal const string Client = "SessionValidator";
    private static readonly object Unavailable = new();

    public static async Task ValidateAsync(TokenValidatedContext context)
    {
        if (!int.TryParse(context.Principal?.FindFirst("profileId")?.Value, out var profileId) || profileId <= 0 ||
            context.SecurityToken is not JsonWebToken token)
        {
            context.Fail("A profile is required.");
            return;
        }

        var http = context.HttpContext.RequestServices.GetRequiredService<IHttpClientFactory>().CreateClient(Client);
        using var request = new HttpRequestMessage(HttpMethod.Get, "http://users.web:8080/api/User/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.EncodedToken);
        try
        {
            using var response = await http.SendAsync(request, context.HttpContext.RequestAborted);
            if (response.IsSuccessStatusCode) return;
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                context.Fail("Session ended.");
                return;
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger(Client).LogWarning("Session validation unavailable ({Reason})", ex.GetType().Name);
        }
        context.HttpContext.Items[Unavailable] = true;
        context.Fail("Session validation unavailable.");
    }

    public static Task ChallengeAsync(JwtBearerChallengeContext context)
    {
        // A temporary outage must not cause the client to discard a valid session.
        if (context.HttpContext.Items.ContainsKey(Unavailable))
        {
            context.HandleResponse();
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        }
        return Task.CompletedTask;
    }
}
