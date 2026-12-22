namespace AskDate.Domain.Entities;

// Bound to a membership, so leaving and rejoining never restores an old grant.
public sealed class AgentKey : BaseEntity
{
    public int ParticipantId { get; set; }
    public Participant Participant { get; set; } = null!;
    [MaxLength(60)] public required string Name { get; set; }
    [MaxLength(64)] public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}
