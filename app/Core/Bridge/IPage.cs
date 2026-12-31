namespace BrainHarness.App.Bridge;

/// <summary>The studio in the web view.</summary>
public interface IPage
{
    /// <summary>
    /// Sends a text on the UI thread. May be called on any thread and returns at once; the task ends when the web view
    /// has taken it. The texts arrive in the order of the calls.
    /// </summary>
    Task SendAsync(string text);
}
