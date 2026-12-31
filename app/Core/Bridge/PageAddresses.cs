namespace BrainHarness.App.Bridge;

/// <summary>What the web view may load (research R22, R27): only the app's own files.</summary>
public static class PageAddresses
{
    /// <summary>MAUI's address for the app's files on Windows and Android.</summary>
    public const string UsualOrigin = "https://0.0.0.1/";

    /// <summary>The same on Mac and iPhone, whose web view does not let an app answer https.</summary>
    public const string AppleOrigin = "app://0.0.0.1/";

    /// <summary>The one of this system. Mac Catalyst counts as iOS here.</summary>
    public static readonly string Origin = OperatingSystem.IsIOS() ? AppleOrigin : UsualOrigin;

    public enum Answer
    {
        /// <summary>One of the app's files, or something the page made itself: MAUI and the web view know what to do.</summary>
        Usual,
        /// <summary>A page of the studio, such as /studio/julia. All of them are index.html.</summary>
        Page,
        /// <summary>Anything else.</summary>
        Refuse,
    }

    public static Answer For(Uri address) => For(address, Origin);

    public static Answer For(Uri address, string origin)
    {
        if (!address.IsAbsoluteUri) return Answer.Refuse;
        if (address.Scheme is "blob" or "data") return Answer.Usual; // pictures and workers that the page made
        if (!IsOwn(address, origin)) return Answer.Refuse;
        var path = address.AbsolutePath;
        return path.StartsWith("/_", StringComparison.Ordinal) || Path.HasExtension(path) ? Answer.Usual : Answer.Page;
    }

    /// <summary>Whether the window may go there.</summary>
    public static bool IsOwn(Uri address) => IsOwn(address, Origin);

    public static bool IsOwn(Uri address, string origin)
    {
        if (!address.IsAbsoluteUri) return false;
        var home = new Uri(origin);
        return address.Scheme == home.Scheme && address.Host == home.Host && address.Port == home.Port && address.UserInfo.Length == 0;
    }
}
