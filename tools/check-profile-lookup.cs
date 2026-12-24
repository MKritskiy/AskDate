#:project ../Share/Infrastructure/Infrastructure.csproj

// dotnet run --file tools/check-profile-lookup.cs
using Infrastructure.Profiles;

static void Check(bool passed, string message)
{
    if (!passed) throw new InvalidOperationException(message);
}

var shared = Guid.NewGuid().ToString("N");
var serviceKey = Guid.NewGuid().ToString("N");
Environment.SetEnvironmentVariable("Jwt__Key", null);
Check(new ProfileLookupKey(null, shared).Value == null, "appsettings alone cannot enable profile lookup");
Check(!new ProfileLookupKey(null, null).Matches(null), "missing keys must not match");

Environment.SetEnvironmentVariable("Jwt__Key", shared);
var fromCalendar = new ProfileLookupKey(null, shared);
var fromUsers = new ProfileLookupKey("", shared);
Check(fromUsers.Matches(fromCalendar.Value), "legacy installations must agree on a service credential");
Check(!fromUsers.Matches(shared), "a JWT signing key is not a service credential");
Check(!fromUsers.Matches(null) && !fromUsers.Matches(""), "missing headers must be rejected");

var configured = new ProfileLookupKey(serviceKey, shared);
Check(configured.Matches(serviceKey), "explicit keys must be preserved");
Check(!configured.Matches(fromCalendar.Value), "do not fall back when an explicit key is configured");
Check(!fromUsers.Matches(serviceKey), "mismatched services must not authorize one another");

foreach (var value in new[] { "short", "DevFallbackJwtKey1234567890ABCDEF1234567890", "YourSuperSecretKeyMinimum32Characters!" })
{
    Environment.SetEnvironmentVariable("Jwt__Key", value);
    Check(new ProfileLookupKey(null, value).Value == null, "sample or short credentials must not enable lookup");
}
Console.WriteLine("OK    Profile lookup with explicit, absent, legacy and mismatched keys");
