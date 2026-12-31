// A complete list of downloads for tests, as app/release.mjs writes it. The files do not exist.
const file = (system, kind, name, bytes, digit) => ({ system, kind, version: "1.2.3", name: `VisualizationPlayground-1.2.3-without-fftw${name}`, bytes, sha256: digit.repeat(64) });

export const EXAMPLE = [
  file("windows", "installer", "-windows-x64.msi", 95971027, "a"),
  file("windows", "zip", "-windows-x64.zip", 121191831, "b"),
  file("android", "apk", ".apk", 20387887, "c"),
  file("mac", "dmg", "-mac.dmg", 150600000, "d"),
];
