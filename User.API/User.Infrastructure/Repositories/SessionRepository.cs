using System.Security.Cryptography;
using System.Text;
using Users.Application.Exceptions;
using Users.Application.Interfaces;
using Users.Domain.Entities;
using Users.Infrastructure.Data;

namespace Users.Infrastructure.Repositories;

internal sealed class SessionRepository(ApplicationDbContext db, SessionDevice device) : ISessionRepository
{
    private static string Digest(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private IQueryable<RefreshSession> Active =>
        db.RefreshSessions.Where(s => s.EndedAt == null && s.ExpiresAt > DateTime.UtcNow);

    public async Task<Guid> StartAsync(User user, string refreshToken)
    {
        using var scope = General.Helpers.CreateTransactionScope();
        // Lock the account until the insert commits. A racing password reset must also revoke this login.
        var current = await db.Users.FromSqlInterpolated(
            $"SELECT * FROM \"Users\" WHERE \"Id\" = {user.Id} FOR UPDATE").AsNoTracking().SingleOrDefaultAsync();
        if (current == null || !current.Verified || current.Salt != user.Salt) throw new AuthorizationException();

        var now = DateTime.UtcNow;
        var session = new RefreshSession
        {
            UserId = user.Id!.Value, Device = device.Name, TokenHash = Digest(refreshToken),
            StartedAt = now, LastSeenAt = now, ExpiresAt = now.AddDays(7)
        };
        db.RefreshSessions.Add(session);
        await db.SaveChangesAsync();
        scope.Complete();
        return session.Id;
    }

    public async Task<(User, Guid)> RotateAsync(string previousToken, string nextToken)
    {
        var hash = Digest(previousToken);
        var replacement = Digest(nextToken);
        var session = Active.Where(s => s.TokenHash == hash);
        var match = await session.AsNoTracking().Select(s => new { s.User, s.Id }).SingleOrDefaultAsync();
        if (match == null || !match.User.Verified) throw new AuthorizationException();

        // A refresh is single-use, even if a concurrent request reads the same row first.
        var now = DateTime.UtcNow;
        var updated = await session.ExecuteUpdateAsync(set => set
            .SetProperty(s => s.TokenHash, replacement)
            .SetProperty(s => s.LastSeenAt, now)
            .SetProperty(s => s.Device, device.Name)
            .SetProperty(s => s.ExpiresAt, now.AddDays(7)));
        if (updated != 1) throw new AuthorizationException();
        return (match.User, match.Id);
    }

    public async Task<User?> AuthenticateAsync(int userId, Guid sessionId)
    {
        var query = Active.Where(s => s.Id == sessionId && s.UserId == userId && s.User.Verified);
        var match = await query.AsNoTracking().Select(s => new { s.User, s.LastSeenAt }).SingleOrDefaultAsync();
        if (match == null) return null;
        var now = DateTime.UtcNow;
        if (match.LastSeenAt < now.AddMinutes(-1))
            await query.Where(s => s.LastSeenAt == match.LastSeenAt)
                .ExecuteUpdateAsync(set => set.SetProperty(s => s.LastSeenAt, now));
        return match.User;
    }

    public Task<List<SessionInfo>> ListAsync(int userId, Guid currentId)
    {
        var now = DateTime.UtcNow;
        return db.RefreshSessions.Where(s => s.UserId == userId)
            .OrderByDescending(s => s.Id == currentId)
            .ThenByDescending(s => s.EndedAt ?? (s.ExpiresAt <= now ? s.ExpiresAt : s.LastSeenAt))
            .Select(s => new SessionInfo(s.Id, s.Device, s.Id == currentId, s.StartedAt, s.LastSeenAt,
                s.EndedAt ?? (s.ExpiresAt <= now ? s.ExpiresAt : null),
                s.EndReason ?? (s.ExpiresAt <= now ? "expired" : null)))
            .ToListAsync();
    }

    private static Task<int> EndAsync(IQueryable<RefreshSession> query, string reason) =>
        query.ExecuteUpdateAsync(set => set
            .SetProperty(s => s.TokenHash, (string?)null)
            .SetProperty(s => s.EndedAt, DateTime.UtcNow)
            .SetProperty(s => s.EndReason, reason));

    public Task<int> RevokeAsync(int userId, Guid currentId, Guid? targetId)
    {
        var others = Active.Where(s => s.UserId == userId && s.Id != currentId);
        return EndAsync(targetId.HasValue ? others.Where(s => s.Id == targetId.Value) : others, "revoked");
    }

    public Task LogoutAsync(Guid? sessionId, string refreshToken)
    {
        // A signed-in tab can log out even if another tab just rotated its refresh token.
        if (sessionId.HasValue) return EndAsync(Active.Where(s => s.Id == sessionId.Value), "logout");
        var hash = Digest(refreshToken);
        return EndAsync(Active.Where(s => s.TokenHash == hash), "logout");
    }

    public Task PasswordChangedAsync(int userId) => EndAsync(Active.Where(s => s.UserId == userId), "password");
}
