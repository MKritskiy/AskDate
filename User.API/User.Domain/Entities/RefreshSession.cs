namespace Users.Domain.Entities;

public sealed class RefreshSession
{
    public Guid Id { get; set; }
    [MaxLength(64)] public string? TokenHash { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    [MaxLength(48)] public string Device { get; set; } = "";
    public DateTime StartedAt { get; set; }
    public DateTime LastSeenAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? EndedAt { get; set; }
    [MaxLength(16)] public string? EndReason { get; set; }
}
