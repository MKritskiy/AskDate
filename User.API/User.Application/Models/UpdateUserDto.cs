namespace Users.Application.Models
{
    public class UpdateUserDto
    {
        public string? PhoneNumber { get; set; }
        public string? CurrentPassword { get; set; }
        public string? Password { get; set; }
    }
}
