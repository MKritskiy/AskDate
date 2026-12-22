using System.ComponentModel.DataAnnotations;
using AskDate.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AskDate.Web.Controllers;

[Authorize, MemberOfGroup, ApiController]
[Route("api/groups/{groupId:int}/agent-keys")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AgentKeysController(IAgentAccess access) : ControllerBase
{
    public record CreateKey([Required, MaxLength(60)] string Name, [Range(1, 365)] int Days);

    [HttpGet]
    public Task<List<AgentKeyInfo>> List(int groupId) => access.ListAsync(groupId, this.GetProfileId());

    [HttpPost]
    public async Task<IActionResult> Create(int groupId, CreateKey dto) =>
        Ok(new { token = await access.IssueAsync(groupId, this.GetProfileId(), dto.Name, dto.Days) });

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Revoke(int groupId, int id) =>
        await access.RevokeAsync(groupId, this.GetProfileId(), id) ? NoContent() : NotFound();
}
