using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AskDate.Infra.Migrations
{
    /// <inheritdoc />
    public partial class DistinguishMidnightFromAllDay : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsAllDay",
                table: "Notes",
                type: "boolean",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsAllDay",
                table: "Notes");
        }
    }
}
