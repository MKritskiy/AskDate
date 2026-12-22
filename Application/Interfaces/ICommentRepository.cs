using AskDate.Domain.Entities;
using Application.Interfaces;

namespace AskDate.Application.Interfaces;

public interface ICommentRepository : IBaseRepository<Comment>
{
    Task<Dictionary<int, int>> CountByNoteAsync(int groupId);
}
