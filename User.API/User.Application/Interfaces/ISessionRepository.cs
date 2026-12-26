using Users.Domain.Entities;

namespace Users.Application.Interfaces;

public record SessionDevice(string Name);
public record SessionInfo(Guid Id, string Device, bool Current, DateTime StartedAt, DateTime LastSeenAt,
    DateTime? EndedAt, string? EndReason);

public interface ISessionRepository
{
    Task<Guid> StartAsync(User user, string refreshToken);
    Task<(User User, Guid SessionId)> RotateAsync(string previousToken, string nextToken);
    Task<User?> AuthenticateAsync(int userId, Guid sessionId);
    Task<List<SessionInfo>> ListAsync(int userId, Guid currentId);
    Task<int> RevokeAsync(int userId, Guid currentId, Guid? targetId);
    Task LogoutAsync(Guid? sessionId, string refreshToken);
    Task PasswordChangedAsync(int userId);
}
