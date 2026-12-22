using AskDate.Application.Interfaces;
using AskDate.Domain.Entities;
using Infrastructure.Repositories;
using System;
using System.Collections.Generic;
using System.Text;
using AskDate.Infra.Data;

namespace AskDate.Infra.Repositories;

public class CommentRepo(ApplicationDbContext context) : BaseRepository<Comment>(context), ICommentRepository
{
    public Task<Dictionary<int, int>> CountByNoteAsync(int groupId) =>
        (from c in context.Comments
         join n in context.Notes on c.NoteId equals n.Id
         where n.GroupId == groupId
         group c by c.NoteId into comments
         select new { Id = comments.Key, Count = comments.Count() })
        .ToDictionaryAsync(c => c.Id, c => c.Count);

    protected override int? GetId(Comment entity)
    {
        return entity.Id;
    }
}
