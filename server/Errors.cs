using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace BrainHarness.Server;

/// <summary>An error that the person may read as it is.</summary>
internal class ApiException(int status, string code, string message) : Exception(message)
{
    public int Status => status;
    public string Code => code;

    /// <summary>What a tool that asked Claude says about it.</summary>
    public virtual string ToolText => Message;

    public static ApiException Invalid(string message) => new(400, "invalid_request", message);
}

internal static class Json
{
    /// <summary>Text stays readable: only what JSON itself needs is escaped.</summary>
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static string Text(JsonNode? node) => node?.ToJsonString(Options) ?? "null";

    public static Task Write(HttpContext context, int status, JsonNode body)
    {
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        return context.Response.WriteAsync(Text(body), context.RequestAborted);
    }
}

/// <summary>Every error of the API leaves as {"error":{"code","message"}} (server-http.md § Errors of the API).</summary>
internal static class Errors
{
    public static void UseApiErrors(this WebApplication app) => app.Use(async (context, next) =>
    {
        try
        {
            await next(context);
        }
        catch (Exception) when (context.RequestAborted.IsCancellationRequested)
        {
            // The visitor left early: nobody waits for an answer
        }
        catch (Exception e) when (!context.Response.HasStarted)
        {
            var error = e as ApiException ?? (e is BadHttpRequestException bad
                ? new ApiException(400, "invalid_request", bad.StatusCode == 413 ? "The request body is larger than 1 MiB." : "The request could not be read.")
                : new ApiException(500, "internal_error", "Something went wrong on the server."));
            if (error.Status >= 500) app.Logger.LogError(e, "{Method} {Path} failed", context.Request.Method, context.Request.Path);
            await Json.Write(context, error.Status, new JsonObject { ["error"] = new JsonObject { ["code"] = error.Code, ["message"] = error.Message } });
        }
    });

    /// <summary>The path as it was asked for, without the query.</summary>
    public static string PathOf(HttpContext context)
    {
        var raw = context.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpRequestFeature>()?.RawTarget;
        return raw is ['/', ..] ? raw.Split('?')[0] : context.Request.Path.ToUriComponent();
    }

    public static Task NotFound(HttpContext context) => Json.Write(context, 404, new JsonObject
    {
        ["message"] = $"Route {context.Request.Method}:{PathOf(context)} not found",
        ["error"] = "Not Found",
        ["statusCode"] = 404,
    });
}
