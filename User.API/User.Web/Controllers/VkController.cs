using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Users.Web.Configurations;

namespace Users.Web.Controllers;

[ApiController]
[Route("api/User/vk")]
[AllowAnonymous]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class VkController(IConfiguration configuration) : ControllerBase
{
    private readonly VkLaunch _vk = new(configuration["Vk:AppId"], configuration["Vk:Secret"],
        bool.TryParse(configuration["Vk:Public"], out var published) && published);

    [HttpGet("config")]
    public IActionResult Config() => Ok(new { appId = _vk.PublicAppId });

    public sealed record LaunchRequest(string LaunchParams);

    [HttpPost("launch")]
    [RequestSizeLimit(16384)]
    public IActionResult Launch(LaunchRequest request)
    {
        if (!_vk.Configured) return StatusCode(StatusCodes.Status503ServiceUnavailable);
        var account = _vk.Verify(request.LaunchParams, DateTimeOffset.UtcNow);
        if (account == null) return Unauthorized();
        return Ok(new { account, appId = configuration["Vk:AppId"] });
    }
}
