using AskDate.Application.Interfaces;
using AskDate.Infra;
using AskDate.Web;
using AskDate.Web.Configurations;
using AskDate.Web.Hubs;
using AskDate.Web.Mcp;
using ModelContextProtocol.AspNetCore;
using AskDate.Web.Services;
using Microsoft.OpenApi.Models;
using Serilog;
using Serilog.Extensions.Logging;
using Web.Configurations;

using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpClient(SessionValidator.Client, client => client.Timeout = TimeSpan.FromSeconds(5))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"] ?? throw new InvalidOperationException("JWT Secret not configured")))
        };
        // SignalR passes the JWT in the query string (browsers can't set headers on WebSocket)
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = SessionValidator.ValidateAsync,
            OnChallenge = SessionValidator.ChallengeAsync,
            OnMessageReceived = context =>
            {
                if (context.Request.Path.StartsWithSegments("/mcp"))
                {
                    context.NoResult();
                    return Task.CompletedTask;
                }
                var accessToken = context.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(accessToken) && context.HttpContext.Request.Path.StartsWithSegments("/hub"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });

var logger = Log.Logger = new LoggerConfiguration()
  .Enrich.FromLogContext()
  .WriteTo.Console()
  .CreateLogger();

logger.Information("Starting web host");

builder.AddLoggerConfigs();
builder.Services.AddControllers();
var appLogger = new SerilogLoggerFactory(logger)
    .CreateLogger<Program>();

builder.Services.AddHttpContextAccessor();
builder.Services.AddMcpServer()
    .WithHttpTransport(options => options.SessionMode = HttpServerSessionMode.Stateless)
    .WithTools<AvailabilityTools>();

builder.Services.AddSignalR();
builder.Services.AddScoped<IRealtimeNotifier, SignalRNotifier>();

// Expected refusals (404 / 403 / 400) become clean ProblemDetails responses
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddProblemDetails();

builder.Services.AddInfrastructureServices(builder.Configuration, appLogger);

builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "AskDate API",
        Version = "v1"
    });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        In = ParameterLocation.Header,
        Description = "Please insert JWT with Bearer into field",
        Name = "Authorization",
        Type = SecuritySchemeType.ApiKey,
        BearerFormat = "JWT",
        Scheme = "Bearer"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            new string[] { }
        }
    });
    c.ResolveConflictingActions(apiDescriptions => apiDescriptions.First());
});
#if (aspire)
builder.AddServiceDefaults();
#endif


var app = builder.Build();

// Outside Development the developer page is off, so route failures through the typed handler
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler();
}

await app.UseAppMiddlewareAndSeedDatabase();
await app.UseAppSwaggerOpenApiServers(
    new List<OpenApiServer>
    {
        new OpenApiServer { Url = "http://localhost:5146"}
    });

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        // "no-cache" keeps volume-mounted edits visible immediately but still lets the browser
        // reuse its copy through ETag revalidation (304) instead of re-downloading every file.
        ctx.Context.Response.Headers["Cache-Control"] = "no-cache";
    }
});

app.UseWhen(context => context.Request.Path.StartsWithSegments("/mcp"), branch =>
    branch.UseMiddleware<AgentAuthentication>());
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<GroupHub>("/hub", options => options.CloseOnAuthenticationExpiration = true);
app.MapMcp("/mcp");
app.MapGet("/api/calendar/config", (IConfiguration configuration) =>
    new { googleClientId = configuration["Calendar:GoogleClientId"] ?? "" });

app.Run();
