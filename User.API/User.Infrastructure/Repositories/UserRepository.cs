using Application.Interfaces;
using Infrastructure.Repositories;
using Users.Application.Interfaces;
using Users.Domain.Entities;
using Users.Infrastructure.Data;

namespace Users.Infrastructure.Repositories
{
    public class UserRepository : BaseRepository<User>, IUserRepository
    {

        public UserRepository(ApplicationDbContext context) : base(context) { }

        public async Task<User> GetUserByEmailAsync(string email)
        {
            var value = email.Trim();
            // Prefer an exact match for legacy addresses that differ only by case.
            return await _dbSet.Where(u => u.Email.ToLower() == value.ToLower())
                .OrderByDescending(u => u.Email == value).ThenBy(u => u.Id)
                .FirstOrDefaultAsync() ?? new User();
        }

        // Serialize the duplicate and first-user checks until registration commits.
        public Task LockRegistrationAsync() =>
            _context.Database.ExecuteSqlRawAsync("LOCK TABLE \"Users\" IN SHARE ROW EXCLUSIVE MODE");

        public Task<bool> HasUsersAsync() => _dbSet.AnyAsync();

        protected override int? GetId(User entity)
        {
            return entity.Id;
        }
    }
}
