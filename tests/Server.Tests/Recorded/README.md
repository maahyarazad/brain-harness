# What the Node server answered

The tests compare the C# server with these files. `record.mjs` recorded them from the Node server, with the clock at 2026-12-29. That server is gone, so **do not edit these files**. To record again, check out the commit in `source.json` and put `record.mjs` into its `server/test/manual/`. Where the C# server answers differently on purpose, say so in `../AcceptedDifferences.cs` and in `specs/008-csharp-maui/contracts/server-http.md` § Accepted differences.

`fft-512.f32` is the output of `fft.c` (window 512, hop 256) for the test signal.
