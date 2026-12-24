using AskDate.Application.Interfaces;
using AskDate.Infra.Repositories;
using AskDate.Application.Services;
using AskDate.Infra.Data;
using Infrastructure.Profiles;
namespace AskDate.Infra;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructureServices(this IServiceCollection services, IConfiguration config, ILogger logger)
    {
        string? connectionString = config.GetConnectionString("ConnectionString");
        services.AddDbContext<ApplicationDbContext>(options => options.UseNpgsql(connectionString));

        services.AddScoped<ICommentRepository, CommentRepo>();
        services.AddScoped<INoteRepository, NoteRepo>();
        services.AddScoped<IGroupRepository, GroupRepo>();
        services.AddScoped<IParticipantRepository, ParticipantRepo>();
        services.AddScoped<INoteConfirmationRepository, NoteConfirmationRepo>();
        services.AddScoped<IAvailabilityMarkRepository, AvailabilityMarkRepo>();
        services.AddScoped<IAgentAccess, Services.AgentAccess>();
        services.AddScoped<ISearchService, Services.SearchService>();
        services.AddSingleton(new ProfileLookupKey(config["Internal:ApiKey"], config["Jwt:Key"]));
        services.AddHttpClient<IProfileApiClient, Services.ProfileApiClient>(client =>
                client.Timeout = TimeSpan.FromSeconds(5))
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });

        services.AddScoped<IGroupService, GroupService>();
        services.AddScoped<INoteService, NoteService>();
        services.AddScoped<ICommentService, CommentService>();
        services.AddScoped<IAvailabilityService, AvailabilityService>();


        logger.LogInformation("{Project} services registered", "Infrastructure");
        return services;
    }
}
