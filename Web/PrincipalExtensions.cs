using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace AskDate.Web;

/// <summary>
/// Shared helpers for resolving the acting profile.
/// Only the signed identity determines the acting profile.
/// </summary>
public static class PrincipalExtensions
{
    public static int GetProfileId(this ControllerBase controller) =>
        GetProfileId(controller.HttpContext);

    public static int GetProfileId(HttpContext httpContext)
    {
        var claim = httpContext.User?.FindFirst("profileId")?.Value;
        if (int.TryParse(claim, out var id) && id > 0) return id;

        return 0;
    }

    public static int GetUserId(this ControllerBase controller)
    {
        var claim = controller.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return int.TryParse(claim, out var id) ? id : 0;
    }
}
