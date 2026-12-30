namespace BrainHarness.App.Screen;

/// <summary>A window's place, or the part of the screen without the taskbar, in the same pixels.</summary>
public readonly record struct WindowPlace(int X, int Y, int Width, int Height)
{
    /// <summary>
    /// This place moved, and made smaller if it must be, until all of it is in <paramref name="area"/>. Windows chooses
    /// where a new window begins, but does not look whether its lower edge is still on the screen.
    /// </summary>
    public WindowPlace Within(WindowPlace area)
    {
        var width = Math.Min(Width, area.Width);
        var height = Math.Min(Height, area.Height);
        return new WindowPlace(
            Math.Clamp(X, area.X, area.X + area.Width - width),
            Math.Clamp(Y, area.Y, area.Y + area.Height - height),
            width,
            height);
    }
}
