using System.Security.Cryptography;
using System.Text;

namespace Infrastructure.Profiles;

/// <summary>Shared by the two services. The lookup endpoint always requires its own credential.</summary>
public sealed class ProfileLookupKey
{
    public const string Header = "X-Internal-Api-Key";
    public string? Value { get; }

    public ProfileLookupKey(string? internalKey, string? signingKey)
    {
        // Never try a second credential if an administrator configured a dedicated key.
        if (!string.IsNullOrWhiteSpace(internalKey))
        {
            Value = internalKey;
            return;
        }

        // Older Compose installs only provision Jwt__Key. Exclude the checked-in
        // appsettings fallback and sample values. Never put the signing key on the wire.
        if (string.IsNullOrWhiteSpace(signingKey)
            || signingKey != Environment.GetEnvironmentVariable("Jwt__Key")
            || signingKey is "DevFallbackJwtKey1234567890ABCDEF1234567890" or "YourSuperSecretKeyMinimum32Characters!"
            || Encoding.UTF8.GetByteCount(signingKey) < 32)
            return;

        var key = HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(signingKey),
            32, info: "AskDate/profile-names/v1"u8.ToArray());
        Value = Convert.ToBase64String(key);
    }

    public bool Matches(string? supplied) =>
        Value != null && !string.IsNullOrEmpty(supplied)
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(Value), Encoding.UTF8.GetBytes(supplied));
}
