using Xunit;
using BrainHarness.App.Screen;

namespace BrainHarness.App.Tests;

public class WindowPlaceTests
{
    private static readonly WindowPlace Area = new(0, 0, 1536, 912);

    [Fact]
    public void A_window_that_fits_stays_where_it_is()
    {
        var place = new WindowPlace(100, 20, 1280, 860);
        Assert.Equal(place, place.Within(Area));
    }

    [Theory]
    [InlineData(130, 130, 130, 52)] // below the lower edge
    [InlineData(400, 20, 256, 20)] // beyond the right edge
    [InlineData(-50, -10, 0, 0)]
    public void It_is_moved_until_all_of_it_can_be_seen(int x, int y, int newX, int newY) =>
        Assert.Equal(new WindowPlace(newX, newY, 1280, 860), new WindowPlace(x, y, 1280, 860).Within(Area));

    [Fact]
    public void On_a_small_screen_it_is_made_smaller() =>
        Assert.Equal(new WindowPlace(0, 0, 1024, 720), new WindowPlace(80, 80, 1280, 860).Within(new WindowPlace(0, 0, 1024, 720)));

    [Fact]
    public void A_second_screen_can_begin_anywhere() =>
        Assert.Equal(new WindowPlace(-1900, 40, 1280, 860), new WindowPlace(-1900, 300, 1280, 860).Within(new WindowPlace(-1920, -100, 1920, 1000)));
}
