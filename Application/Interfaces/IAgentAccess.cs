namespace AskDate.Application.Interfaces;

public record AgentScope(int GroupId, int ProfileId, string GroupName, bool UnmarkedDaysFree);
public record AgentKeyInfo(int Id, string Name, DateTimeOffset ExpiresAt);

public interface IAgentAccess
{
    Task<List<AgentKeyInfo>> ListAsync(int groupId, int profileId);
    Task<string> IssueAsync(int groupId, int profileId, string name, int days);
    Task<bool> RevokeAsync(int groupId, int profileId, int id);
    Task<AgentScope?> ResolveAsync(string token);
}
