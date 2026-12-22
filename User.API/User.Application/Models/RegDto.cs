using System.ComponentModel.DataAnnotations;

namespace Users.Application.Models
{
    public class RegDto
    {
        [Required, EmailAddress, MaxLength(254)]
        public string Email { get; set; } = string.Empty;
        [Required, StringLength(256, MinimumLength = 8)]
        public string Password { get; set; } = string.Empty;
        [Required, Compare(nameof(Password))]
        public string ConfirmPassword { get; set; } = string.Empty;
        [MaxLength(80)]
        public string? FirstName { get; set; }
        [MaxLength(80)]
        public string? LastName { get; set; }
    }
}
