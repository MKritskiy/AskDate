using static AskDate.Application.Services.AvailabilityInput;
using AskDate.Application.DTO;
using AskDate.Application.Interfaces;
using AskDate.Application.Services;
using AskDate.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AskDate.Web.Controllers;

/// <summary>Personal free/busy marks of the members of a group.</summary>
[ApiController]
[Route("api/groups/{groupId}/availability")]
[Authorize]
[MemberOfGroup]
public class AvailabilityController(IAvailabilityService availabilityService) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetByGroup(int groupId)
    {
        return Ok(await availabilityService.GetByGroupAsync(groupId, this.GetProfileId()));
    }

    /// <summary>
    /// Adds a mark on every listed day for the current user. Overlaps are resolved by the server:
    /// same-type neighbours merge, the new mark overrides the other type. With <c>erase</c> the
    /// mark is wiped from the days instead (the brush was dragged over marks already there).
    /// Returns the user's marks on those days as they are stored now.
    /// </summary>
    [HttpPut]
    public async Task<IActionResult> Set(int groupId, SetAvailabilityDto dto)
    {
        if (!Enum.IsDefined(dto.Type))
            return BadRequest($"Type must be {(int)AvailabilityType.Free} (free) or {(int)AvailabilityType.Busy} (busy).");
        if (!TryParseDates(dto.Dates, out var dates, out var error))
            return BadRequest(error);
        if (!TryParseRange(dto.StartTime, dto.EndTime, out var start, out var end, out error))
            return BadRequest(error);

        var marks = await availabilityService.SetAsync(
            groupId, this.GetProfileId(), dates, dto.Type, start, end, dto.ReplaceIds, dto.Erase);
        return Ok(marks);
    }

    /// <summary>Removes own marks by ids, or every own mark on the listed days. Returns the marks left on the touched days.</summary>
    [HttpDelete]
    public async Task<IActionResult> Remove(int groupId, RemoveAvailabilityDto dto)
    {
        var ids = dto.Ids ?? new List<int>();
        if (ids.Count > AvailabilityService.MaxIdsPerRequest)
            return BadRequest($"At most {AvailabilityService.MaxIdsPerRequest} mark ids per request.");

        List<DateOnly> dates;
        if (ids.Count > 0)
        {
            dates = new List<DateOnly>();
        }
        else if (!TryParseDates(dto.Dates, out dates, out var error))
        {
            return BadRequest(error);
        }

        var marks = await availabilityService.RemoveAsync(groupId, this.GetProfileId(), ids, dates);
        return Ok(marks);
    }

    [HttpDelete("all")]
    public async Task<IActionResult> RemoveAll(int groupId)
    {
        await availabilityService.RemoveAllAsync(groupId, this.GetProfileId());
        return NoContent();
    }
}
