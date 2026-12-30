package space.visualizationplayground.studio;

import android.webkit.JavascriptInterface;

/**
 * window.AppFiles in the studio's page: takes the pieces of a large file, several times faster than messages do
 * (specs/008-csharp-maui/contracts/app-bridge.md, Files, 6). In Java, because the web view looks for the annotation, and C#'s own way
 * to set it does not survive the trimming of a release build.
 */
public final class AppFiles {
    /** Written in C#: AppFilesInterface.cs. */
    public interface Receiver {
        /** Returns "" when the piece is written, otherwise what went wrong. */
        String piece(long id, int index, String data);
    }

    private final Receiver receiver;

    public AppFiles(Receiver receiver) {
        this.receiver = receiver;
    }

    /** Called on a thread of the web view, while the page waits. */
    @JavascriptInterface
    public String piece(long id, int index, String data) {
        return data == null ? "write-failed" : receiver.piece(id, index, data);
    }
}
