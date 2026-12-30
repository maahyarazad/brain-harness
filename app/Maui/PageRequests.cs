using BrainHarness.App.Bridge;

namespace BrainHarness.App;

/// <summary>Answers what the page asks for: its own files, and nothing from outside (research R22).</summary>
internal static class PageRequests
{
    public static void Answer(WebViewWebResourceRequestedEventArgs request)
    {
        switch (PageAddresses.For(request.Uri))
        {
            case PageAddresses.Answer.Page:
                request.Handled = true;
                // Without a charset: Android would show the source. The page names its own
                request.SetResponse(200, "OK", "text/html", FileSystem.OpenAppPackageFileAsync("wwwroot/index.html")!);
                break;
            case PageAddresses.Answer.Refuse:
                request.Handled = true;
                request.SetResponse(403, "Refused by the app");
                break;
        }
    }
}
