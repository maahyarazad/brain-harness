using System.Text.Json;
using ModelContextProtocol.Protocol;

namespace BrainHarness.Server.Mcp;

/// <summary>
/// Compares a tool's arguments with its schema, which the MCP SDK does not do, and words the problems as before
/// (server-http.md § Tools, point 3). Covers what our tools use: types, required, enum and minLength.
/// </summary>
internal static class ArgumentCheck
{
    /// <returns>What is wrong, or null.</returns>
    public static string? Problem(string tool, JsonElement schema, IDictionary<string, JsonElement>? arguments)
    {
        if (!schema.TryGetProperty("properties", out var properties)) return null;
        var required = schema.TryGetProperty("required", out var names) ? names.EnumerateArray().Select(n => n.GetString()).ToHashSet() : [];
        List<string> problems = [];
        foreach (var property in properties.EnumerateObject())
        {
            JsonElement? value = arguments is not null && arguments.TryGetValue(property.Name, out var given) ? given : null;
            if (value is null && !required.Contains(property.Name)) continue;
            if (Problem(property.Value, value) is { } problem) problems.Add($"{problem} at {property.Name}");
        }
        return problems.Count == 0 ? null : $"MCP error -32602: Input validation error: Invalid arguments for tool {tool}: {string.Join('\n', problems)}";
    }

    /// <summary>The same for a prompt, whose arguments are all texts.</summary>
    public static string? PromptProblem(Prompt prompt, IDictionary<string, JsonElement>? arguments)
    {
        var problems = (prompt.Arguments ?? [])
            .Select(argument => (argument.Name, argument.Required, Value: arguments is not null && arguments.TryGetValue(argument.Name, out var given) ? given : (JsonElement?)null))
            .Where(a => a.Value is { } value ? value.ValueKind != JsonValueKind.String : a.Required == true)
            .Select(a => $"Invalid input: expected string, received {NameOf(a.Value)} at {a.Name}")
            .ToList();
        return problems.Count == 0 ? null : $"MCP error -32602: Invalid arguments for prompt {prompt.Name}: {string.Join('\n', problems)}";
    }

    private static string? Problem(JsonElement schema, JsonElement? value)
    {
        if (schema.TryGetProperty("enum", out var allowed))
        {
            return value is { ValueKind: JsonValueKind.String } text && allowed.EnumerateArray().Any(a => a.ValueEquals(text.GetString()))
                ? null
                : $"Invalid option: expected one of {string.Join('|', allowed.EnumerateArray().Select(a => a.GetRawText()))}";
        }
        var received = NameOf(value);
        if (schema.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String)
        {
            var expected = type.GetString()!;
            var fits = expected == received || (expected == "integer" && received == "number" && value!.Value.TryGetInt64(out _));
            if (!fits) return $"Invalid input: expected {expected}, received {received}";
        }
        if (received == "string" && schema.TryGetProperty("minLength", out var min) && value!.Value.GetString()!.Length < min.GetInt32())
            return $"Too small: expected string to have >={min.GetInt32()} characters";
        return null;
    }

    private static string NameOf(JsonElement? value) => value?.ValueKind switch
    {
        null or JsonValueKind.Undefined => "undefined",
        JsonValueKind.True or JsonValueKind.False => "boolean",
        var kind => kind.Value.ToString().ToLowerInvariant(), // string, number, object, array, null
    };
}
