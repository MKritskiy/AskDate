using System.Net.Http.Headers;
using AskDate.Application.Interfaces;

namespace AskDate.Web.Mcp;

// Only runs on the MCP transport. The grant is never a JWT or an identity for the REST API.
public sealed class AgentAuthentication(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, IAgentAccess access)
    {
        var request = context.Request;
        if (request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        var scope = AuthenticationHeaderValue.TryParse(request.Headers.Authorization, out var header)
            && header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) && header.Parameter != null
            ? await access.ResolveAsync(header.Parameter) : null;
        if (scope == null)
        {
            context.Response.Headers.WWWAuthenticate = "Bearer";
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        context.Features.Set(scope);
        await next(context);
    }
}
