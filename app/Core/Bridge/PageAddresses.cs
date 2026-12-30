namespace BrainHarness.App.Bridge;

/// <summary>What the web view may load (research R22): only the app's own files.</summary>
public static class PageAddresses
{
    /// <summary>MAUI's address for the app's files.</summary>
    public const string Origin = "https://0.0.0.1/";
    private static readonly Uri Home = new(Origin);

    public enum Answer
    {
        /// <summary>One of the app's files, or something the page made itself: MAUI and the web view know what to do.</summary>
        Usual,
        /// <summary>A page of the studio, such as /studio/julia. All of them are index.html.</summary>
        Page,
        /// <summary>Anything else.</summary>
        Refuse,
    }

    public static Answer For(Uri address)
    {
        if (!address.IsAbsoluteUri) return Answer.Refuse;
        if (address.Scheme is "blob" or "data") return Answer.Usual; // pictures and workers that the page made
        if (!IsOwn(address)) return Answer.Refuse;
        var path = address.AbsolutePath;
        return path.StartsWith("/_", StringComparison.Ordinal) || Path.HasExtension(path) ? Answer.Usual : Answer.Page;
    }

    /// <summary>Whether the window may go there.</summary>
    public static bool IsOwn(Uri address) =>
        address.IsAbsoluteUri && address.Scheme == Home.Scheme && address.Host == Home.Host && address.Port == Home.Port && address.UserInfo.Length == 0;
}
