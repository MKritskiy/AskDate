using Domain.Constants;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Serilog;
using Serilog.Extensions.Logging;
using System.Text;
using Users.Infrastructure;
using Users.Web.Configurations;
using Web.Configurations;
using System.Security.Claims;
using Users.Application.Interfaces;
var builder = WebApplication.CreateBuilder(args);


var logger = Log.Logger = new LoggerConfiguration()
  .Enrich.FromLogContext()
  .WriteTo.Console()
  .CreateLogger();

logger.Information("Starting web host");

builder.AddLoggerConfigs();
builder.Services.AddControllers();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped(sp => SessionDeviceInfo.FromRequest(sp.GetRequiredService<IHttpContextAccessor>().HttpContext!.Request));


builder.Services.AddCors(options =>
{
    options.AddPolicy("customPolicy", builder =>
    {
        builder.AllowAnyMethod()
               .AllowAnyHeader()
               .AllowAnyOrigin();
    });
});
var appLogger = new SerilogLoggerFactory(logger)
    .CreateLogger<Program>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        // Reflect promotions, demotions and account deletion on the next request.
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var identity = (ClaimsIdentity)context.Principal!.Identity!;
                if (!int.TryParse(identity.FindFirst(ClaimTypes.NameIdentifier)?.Value, out var id)
                    || !Guid.TryParse(identity.FindFirst("session_id")?.Value, out var sessionId))
                {
                    context.Fail("Missing identity.");
                    return;
                }
                var sessions = context.HttpContext.RequestServices.GetRequiredService<ISessionRepository>();
                var user = await sessions.AuthenticateAsync(id, sessionId);
                if (user == null)
                {
                    context.Fail("Account not available.");
                    return;
                }
                foreach (var role in identity.FindAll(ClaimTypes.Role).ToList()) identity.RemoveClaim(role);
                identity.AddClaim(new Claim(ClaimTypes.Role, user.Role));
            }
        };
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
    });

builder.Services.AddInfrastructureServices(builder.Configuration, appLogger);
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "AskDate Users API",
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
app.UseCors("customPolicy");
// app.UseCors(x => x.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
await app.UseAppMiddlewareAndSeedDatabase();
await app.UseAppSwaggerOpenApiServers(
    new List<OpenApiServer>
    {
        new OpenApiServer { Url = GatewayConstants.GATEWAY_SERVER_HOST + GatewayConstants.USER_API_ROUTE },
        new OpenApiServer { Url = GatewayConstants.GATEWAY_EXTERNAL_HOST + GatewayConstants.USER_API_ROUTE },
        new OpenApiServer { Url = GatewayConstants.USER_CONTAINER_EXTERNAL_HOST}
    });
app.UseAuthentication();
app.UseAuthorization();
app.Run();
