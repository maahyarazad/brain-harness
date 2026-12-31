# Makes a package that can be installed, and checks it (docs/app.md):
#
#   app/pack.ps1 windows     app/packages/VisualizationPlayground-<version>-windows-x64.msi, which installs the app, and
#                            the same as a .zip, which only has to be unpacked
#   app/pack.ps1 android     app/packages/VisualizationPlayground-<version>.apk, signed with the owner's key:
#                            ANDROID_KEYSTORE (the file), ANDROID_KEYSTORE_PASSWORD and ANDROID_KEY_ALIAS
#
#   -TestKey        Android: signs with this computer's key for tests. Such an app cannot be updated by a real one
#   -WithoutFftw    uses the C# FFT, and leaves out FFTW and everything that names it
#   -NoStart        Windows: does not start the finished program, for a computer that cannot show a window
#   -TryInstall     Windows: also installs the app on this computer, updates it, starts it and removes it again. Only
#                   where it is not installed
#
# Runs in Windows PowerShell and in pwsh; the Android package also on Linux. It builds in bin/pack/, apart from other builds.
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('windows', 'android')]
    [string] $System,
    [switch] $TestKey,
    [switch] $WithoutFftw,
    [switch] $NoStart,
    [switch] $TryInstall
)
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot
$onWindows = [IO.Path]::DirectorySeparatorChar -eq '\'
$exe = if ($onWindows) { '.exe' } else { '' }
$name = 'VisualizationPlayground'

function Invoke-Tool([string] $Program, [string[]] $Arguments) {
    # Windows PowerShell takes a tool's warnings on stderr for errors when its output is redirected
    $ErrorActionPreference = 'Continue'
    & $Program @Arguments | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $Program -Leaf) failed with exit code $LASTEXITCODE" }
}

# Node 22.15 can unpack what is inside an Android package. An older one is left alone, and npm lends us a newer one.
function Invoke-Node([string[]] $Arguments) {
    $found = & node --version
    if (-not $found) { throw 'Node.js was not found. Install it from https://nodejs.org' }
    if ([version] $found.TrimStart('v') -ge [version] '22.15.0') { Invoke-Tool 'node' $Arguments }
    else { Invoke-Tool 'npx' (@('-y', '-p', 'node@24', '--', 'node') + $Arguments) }
}

# The Windows installer (app/installer/) from the folder with the finished program. Returns the path of the .msi.
function New-Installer([string] $Files, [string] $Version, [string] $Name, [string[]] $More = @()) {
    $place = (Join-Path $root "$work/installer/$Version").Replace('\', '/')
    # A fresh folder: WiX must not take an earlier build for this one
    if (Test-Path $place) { Remove-Item $place -Recurse -Force }
    # WiX does not know --artifacts-path
    Invoke-Tool 'dotnet' (@('build', 'app/installer/Setup.wixproj', '-c', 'Release', "-p:BaseOutputPath=$place/bin/", "-p:BaseIntermediateOutputPath=$place/obj/",
        "-p:AppFiles=$Files", "-p:AppVersion=$Version", "-p:OutputName=$Name", '-v:minimal', '-nologo') + $More)
    $found = Get-ChildItem "$place/bin" -Recurse -Filter "$Name.msi" | Select-Object -First 1
    if (-not $found) { throw "WiX made no $Name.msi" }
    return $found.FullName
}

# The Android SDK and a JDK that .NET for Android accepts: 21, as in Android Studio. JAVA_HOME may name another one.
function Find-Android {
    $sdks = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT)
    if ($env:LOCALAPPDATA) { $sdks += Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
    if ($env:HOME) { $sdks += (Join-Path $env:HOME 'Android/Sdk'), (Join-Path $env:HOME 'Library/Android/sdk') }
    $sdk = $sdks | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if (-not $sdk) { throw 'The Android SDK was not found. Install Android Studio, or set ANDROID_HOME.' }

    $jdks = @($env:JAVA_HOME)
    if ($env:ProgramFiles) {
        $jdks += Join-Path $env:ProgramFiles 'Android/Android Studio/jbr'
        $jdks += Get-ChildItem (Join-Path $env:ProgramFiles '*/jdk-21*') -Directory -ErrorAction SilentlyContinue | ForEach-Object FullName
    }
    $jdks += '/opt/android-studio/jbr', '/Applications/Android Studio.app/Contents/jbr/Contents/Home'
    foreach ($jdk in $jdks) {
        if (-not $jdk -or -not (Test-Path (Join-Path $jdk "bin/javac$exe")) -or -not (Test-Path (Join-Path $jdk 'release'))) { continue }
        if ((Get-Content (Join-Path $jdk 'release') -Raw) -match 'JAVA_VERSION="21\.') { return @{ Sdk = $sdk; Jdk = $jdk } }
    }
    throw 'A JDK 21 was not found. Android Studio brings one, or set JAVA_HOME.'
}

$project = Join-Path $root 'app/Maui/BrainHarness.App.csproj'
$about = Get-Content $project -Raw
$version = [regex]::Match($about, '<ApplicationDisplayVersion>([^<]+)<').Groups[1].Value
$number = [regex]::Match($about, '<ApplicationVersion>([^<]+)<').Groups[1].Value
if (-not $version -or -not $number) { throw "The version was not found in $project" }

$signing = @()
if ($System -eq 'windows') {
    if (-not $onWindows) { throw 'The Windows package can only be built on Windows.' }
    $framework = 'net11.0-windows10.0.19041.0'
    $fftw = 'windows/fftw3f.dll'
    # Windows Installer compares versions as three numbers with these limits
    $parts = $version.Split('.')
    if ($version -notmatch '^\d{1,3}\.\d{1,3}\.\d{1,5}$' -or [int] $parts[0] -gt 255 -or [int] $parts[1] -gt 255 -or [int] $parts[2] -gt 65535 -or $version -eq '0.0.0') {
        throw "ApplicationDisplayVersion is $version. For the Windows installer it must be three numbers such as 1.0.1, at most 255.255.65535."
    }
    # installer.mjs looks more closely, but only after minutes of building
    if ($TryInstall -and (Test-Path "$env:LOCALAPPDATA/Programs/Visualization Playground")) {
        throw 'The app is installed on this computer. Remove it first (Settings, Apps, Installed apps), or leave out -TryInstall.'
    }
}
else {
    $framework = 'net11.0-android'
    $fftw = 'android-arm64/libfftw3f.so'
    $android = Find-Android
    if (-not $TestKey) {
        foreach ($variable in 'ANDROID_KEYSTORE', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS') {
            if (-not [Environment]::GetEnvironmentVariable($variable)) {
                throw "$variable is not set. docs/app.md says how to make the key, or use -TestKey for a package only for tests."
            }
        }
        if (-not (Test-Path $env:ANDROID_KEYSTORE -PathType Leaf)) { throw 'ANDROID_KEYSTORE names a file that does not exist.' }
        # The build reads the password itself: "env:" is the name of the variable, so no command and no log contains it
        $signing = '-p:AndroidKeyStore=true', "-p:AndroidSigningKeyStore=$((Resolve-Path $env:ANDROID_KEYSTORE).Path)",
            "-p:AndroidSigningKeyAlias=$env:ANDROID_KEY_ALIAS",
            '-p:AndroidSigningStorePass=env:ANDROID_KEYSTORE_PASSWORD', '-p:AndroidSigningKeyPass=env:ANDROID_KEYSTORE_PASSWORD'
    }
}

$before = @{ PATH = $env:PATH; VITE_USE_FFTW = $env:VITE_USE_FFTW }
Push-Location $root
try {
    if (-not $WithoutFftw -and -not (Test-Path "native/fftw/out/$fftw")) {
        & (Join-Path $root 'native/fftw/build.ps1') $(if ($System -eq 'windows') { 'windows' } else { 'android-arm64' })
    }

    Write-Host "`nThe studio" -ForegroundColor Cyan
    Push-Location web-client
    try {
        if (-not (Test-Path 'node_modules')) { Invoke-Tool 'npm' @('ci') }
        $env:VITE_USE_FFTW = if ($WithoutFftw) { 'false' } else { 'true' }
        Invoke-Node @('node_modules/vite/bin/vite.js', 'build', '--config', 'vite.app.config.js', '--logLevel', 'warn')
    }
    finally { Pop-Location }

    Write-Host "`nThe app $version ($number) for $System" -ForegroundColor Cyan
    $work = "bin/pack/$System$(if ($WithoutFftw) { '-without-fftw' })"
    if (Test-Path "$work/publish") { Remove-Item "$work/publish" -Recurse -Force }
    # Without files for a debugger, which name the folders of this computer
    $options = @('publish', $project, '-f', $framework, '-c', 'Release', '--artifacts-path', $work,
        "-p:UseFftw=$(if ($WithoutFftw) { 'false' } else { 'true' })", '-p:DebugType=none', '-p:DebugSymbols=false', '-v:minimal', '-nologo')
    if ($System -eq 'android') {
        $options += "-p:AndroidSdkDirectory=$($android.Sdk)", "-p:JavaSdkDirectory=$($android.Jdk)"
        $env:PATH = (Join-Path $android.Jdk 'bin') + [IO.Path]::PathSeparator + $env:PATH
    }
    Invoke-Tool 'dotnet' ($options + $signing)
    # The list of the libraries needs both apps, so it can be compared only on Windows
    if ($onWindows) { Invoke-Node @('app/licences.mjs', '--check', "$work/obj/BrainHarness.App/project.assets.json") }

    Write-Host "`nThe package" -ForegroundColor Cyan
    $published = (Get-ChildItem "$work/publish/BrainHarness.App" -Directory | Select-Object -First 1).FullName
    $label = "$name-$version$(if ($WithoutFftw) { '-without-fftw' })"
    if ($System -eq 'windows') {
        $package = "$work/$label-windows-x64.zip"
        # One folder in the zip, so that unpacking does not scatter hundreds of files
        $folder = Join-Path (Split-Path $published) $name
        Rename-Item $published $name
        if (Test-Path $package) { Remove-Item $package }
        Invoke-Tool (Join-Path $env:SystemRoot 'System32\tar.exe') @('-a', '-c', '-f', $package, '-C', (Split-Path $folder), $name)
        $check = @('app/checks/windowsPackage.mjs', $package)
        if ($NoStart) { $check += '--no-start' }
    }
    else {
        $package = "$work/$label$(if ($TestKey) { '-test-key' }).apk"
        Copy-Item (Get-ChildItem $published -Filter '*-Signed.apk' | Select-Object -First 1).FullName $package -Force
        $check = @('app/checks/package.mjs', $package)
        if ($TestKey) { $check += '--test-key' }
    }
    if ($WithoutFftw) { $check += '--without-fftw' }
    Invoke-Node $check
    $packages = @($package)

    if ($System -eq 'windows') {
        Write-Host "`nThe installer" -ForegroundColor Cyan
        $installer = New-Installer $folder $version "$label-windows-x64"
        $check = @('app/checks/installer.mjs', $installer, $package)
        if ($TryInstall) {
            # An older version to update from: the same program with one more file, which the update must remove
            $olderFiles = "$work/installer/before"
            if (Test-Path $olderFiles) { Remove-Item $olderFiles -Recurse -Force }
            New-Item -ItemType Directory -Force "$work/installer" | Out-Null
            Copy-Item $folder $olderFiles -Recurse
            Set-Content "$olderFiles/wwwroot/only-in-the-older-version.txt" 'For app/checks/installer.mjs' -Encoding Ascii
            $older = New-Installer (Resolve-Path $olderFiles).Path '0.0.0' "$name-0.0.0-only-for-the-check" @('-p:Compression=none', '-p:SuppressValidation=true')
            Remove-Item $olderFiles -Recurse -Force
            $check += '--install', $older
            if ($NoStart) { $check += '--no-start' }
        }
        Invoke-Node $check
        $packages = @($installer, $package)
    }

    # Only packages that passed their checks get there
    New-Item -ItemType Directory -Force 'app/packages' | Out-Null
    Write-Host ''
    foreach ($package in $packages) {
        $finished = Join-Path $root "app/packages/$(Split-Path $package -Leaf)"
        Move-Item $package $finished -Force
        Write-Host $finished -ForegroundColor Green
    }
    if ($System -eq 'android' -and -not $TestKey) {
        Write-Host "Before the next version for a phone, raise ApplicationVersion (now $number) in app/Maui/BrainHarness.App.csproj."
    }
}
finally {
    Pop-Location
    $env:PATH = $before.PATH
    $env:VITE_USE_FFTW = $before.VITE_USE_FFTW
}
