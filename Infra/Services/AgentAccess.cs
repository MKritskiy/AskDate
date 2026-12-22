using System.Security.Cryptography;
using System.Text;
using AskDate.Application.Interfaces;
using AskDate.Domain.Entities;
using AskDate.Infra.Data;

namespace AskDate.Infra.Services;

public sealed class AgentAccess(ApplicationDbContext db, IProfileApiClient profiles) : IAgentAccess
{
    private const string Prefix = "ad_mcp_";
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private IQueryable<AgentKey> OwnKeys(int groupId, int profileId) =>
        db.AgentKeys.Where(k => k.Participant.ProfileId == profileId && k.Participant.GroupId == groupId);

    public Task<List<AgentKeyInfo>> ListAsync(int groupId, int profileId) =>
        OwnKeys(groupId, profileId).Where(k => k.ExpiresAt > DateTimeOffset.UtcNow)
            .OrderByDescending(k => k.Created)
            .Select(k => new AgentKeyInfo(k.Id!.Value, k.Name, k.ExpiresAt)).ToListAsync();

    public async Task<string> IssueAsync(int groupId, int profileId, string name, int days)
    {
        var participantId = await db.Participants.Where(p => p.ProfileId == profileId && p.GroupId == groupId)
            .Select(p => p.Id).FirstOrDefaultAsync() ?? throw new UnauthorizedAccessException();
        await OwnKeys(groupId, profileId).Where(k => k.ExpiresAt <= DateTimeOffset.UtcNow).ExecuteDeleteAsync();
        var token = Prefix + Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        db.AgentKeys.Add(new AgentKey
        {
            ParticipantId = participantId, Name = name.Trim(), TokenHash = Hash(token),
            ExpiresAt = DateTimeOffset.UtcNow.AddDays(days)
        });
        await db.SaveChangesAsync();
        return token;
    }

    public async Task<bool> RevokeAsync(int groupId, int profileId, int id) =>
        await OwnKeys(groupId, profileId).Where(k => k.Id == id).ExecuteDeleteAsync() > 0;

    public async Task<AgentScope?> ResolveAsync(string token)
    {
        if (token.Length != Prefix.Length + 64 || !token.StartsWith(Prefix, StringComparison.Ordinal)) return null;
        var hash = Hash(token);
        var scope = await (from key in db.AgentKeys
                           join g in db.Groups on key.Participant.GroupId equals g.Id
                           where key.TokenHash == hash && key.ExpiresAt > DateTimeOffset.UtcNow
                           select new AgentScope(key.Participant.GroupId, key.Participant.ProfileId,
                               g.Name, key.Participant.UnmarkedDaysFree)).SingleOrDefaultAsync();
        if (scope == null) return null;
        // Profiles live in the separate users database. Fail closed if the owner no longer exists.
        var owners = await profiles.GetProfileNamesAsync([scope.ProfileId]);
        return owners.ContainsKey(scope.ProfileId) ? scope : null;
    }
}
