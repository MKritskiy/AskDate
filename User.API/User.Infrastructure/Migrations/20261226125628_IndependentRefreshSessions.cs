using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Users.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class IndependentRefreshSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RefreshSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    UserId = table.Column<int>(type: "integer", nullable: false),
                    Device = table.Column<string>(type: "character varying(48)", maxLength: 48, nullable: false),
                    StartedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    LastSeenAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    EndedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    EndReason = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RefreshSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RefreshSessions_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RefreshSessions_TokenHash",
                table: "RefreshSessions",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RefreshSessions_UserId",
                table: "RefreshSessions",
                column: "UserId");

            // Legacy sessions expire seven days after the most recent login/refresh.
            // Keep the nullable columns for an image rollback, without usable copies of tokens.
            migrationBuilder.Sql("""
                INSERT INTO "RefreshSessions" ("Id", "TokenHash", "UserId", "Device", "StartedAt", "LastSeenAt", "ExpiresAt")
                SELECT gen_random_uuid(), upper(encode(sha256(convert_to("RefreshToken", 'UTF8')), 'hex')),
                       "Id", '', "RefreshTokenExpiry" - interval '7 days', "RefreshTokenExpiry" - interval '7 days', "RefreshTokenExpiry"
                  FROM "Users" WHERE "RefreshToken" <> '' AND "RefreshTokenExpiry" > now() AND "Verified";
                UPDATE "Users" SET "RefreshToken" = NULL, "RefreshTokenExpiry" = NULL
                 WHERE "RefreshToken" IS NOT NULL OR "RefreshTokenExpiry" IS NOT NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RefreshSessions");
        }
    }
}
