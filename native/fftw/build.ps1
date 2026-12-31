# Builds FFTW (single precision) for one system and puts it where native/fftw/Fftw.targets looks for it.
#
#   native/fftw/build.ps1 windows         out/windows/fftw3f.dll         (needs Visual Studio's C++ tools)
#   native/fftw/build.ps1 android-arm64   out/android-arm64/libfftw3f.so (needs the Android NDK 27.1)
#   native/fftw/build.ps1 android-x64     out/android-x64/libfftw3f.so   (the emulator)
#   native/fftw/build.ps1 apple           out/apple/fftw3f.xcframework   (iPhone, its simulator and Mac Catalyst; needs a Mac with Xcode)
#   native/fftw/build.ps1 macos           out/macos/libfftw3f.dylib      (the tests on a Mac; needs a Mac with Xcode)
#
# CMake and Ninja come from the PATH or from the Android SDK. Tools are looked for in the usual places and in
# ANDROID_HOME and ANDROID_NDK_HOME. Runs in Windows PowerShell and in pwsh. On a Linux server nothing is built:
# Ubuntu's package libfftw3-single3 is used there.
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('windows', 'android-arm64', 'android-x64', 'apple', 'macos')]
    [string] $Target
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$version = '3.3.11'
$sha256 = '5630c24cdeb33b131612f7eb4b1a9934234754f9f388ff8617458d0be6f239a1'
$ndkVersion = '27.1'
# The oldest systems of the apps (app/Maui/BrainHarness.App.csproj): iOS 17, whose Mac Catalyst is part of macOS 14
$iosVersion = '17.0'
$macVersion = '14.0'
$functions = 'fftwf_malloc', 'fftwf_free', 'fftwf_plan_dft_r2c_1d', 'fftwf_execute', 'fftwf_destroy_plan', 'fftwf_version'

$onWindows = [IO.Path]::DirectorySeparatorChar -eq '\'
$exe = if ($onWindows) { '.exe' } else { '' }
$sourceFolder = Join-Path $PSScriptRoot 'src'
$source = Join-Path $sourceFolder "fftw-$version"
$build = Join-Path (Join-Path $PSScriptRoot 'build') $Target
$out = Join-Path (Join-Path $PSScriptRoot 'out') $Target
$forApple = $Target -in 'apple', 'macos'
# Windows PowerShell does not know $IsMacOS, which is then empty
if ($forApple -and -not $IsMacOS) { throw "FFTW for '$Target' can only be built on a Mac with Xcode." }

function Invoke-Tool([string] $Program, [string[]] $Arguments) {
    # Windows PowerShell takes a tool's warnings on stderr for errors when its output is redirected
    $ErrorActionPreference = 'Continue'
    & $Program @Arguments | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $Program -Leaf) failed with exit code $LASTEXITCODE" }
}

function Find-AndroidSdk {
    $places = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT)
    if ($env:LOCALAPPDATA) { $places += Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
    if ($env:HOME) { $places += (Join-Path $env:HOME 'Android/Sdk'), (Join-Path $env:HOME 'Library/Android/sdk') }
    $places | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}

function Find-Ndk {
    if ($env:ANDROID_NDK_HOME -and (Test-Path $env:ANDROID_NDK_HOME)) { return $env:ANDROID_NDK_HOME }
    $sdk = Find-AndroidSdk
    if ($sdk) {
        $found = Get-ChildItem (Join-Path $sdk 'ndk') -Directory -Filter "$ndkVersion.*" -ErrorAction SilentlyContinue |
            Sort-Object Name | Select-Object -Last 1
        if ($found) { return $found.FullName }
    }
    throw "The Android NDK $ndkVersion was not found. Install it with Android Studio's SDK Manager, or set ANDROID_NDK_HOME."
}

# A program from the PATH, else from the newest CMake folder of the Android SDK (which holds Ninja too).
function Find-BuildTool([string] $Name) {
    $onPath = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($onPath) { return $onPath.Source }
    $sdk = Find-AndroidSdk
    if ($sdk) {
        $found = Get-ChildItem (Join-Path $sdk "cmake/*/bin/$Name$exe") -ErrorAction SilentlyContinue |
            Sort-Object { [version] ($_.Directory.Parent.Name -replace '[^0-9.].*$', '') } | Select-Object -Last 1
        if ($found) { return $found.FullName }
    }
    throw "$Name was not found. Install it, or install CMake with Android Studio's SDK Manager (it brings Ninja)."
}

# Puts the C++ compiler of Visual Studio into this process's environment.
function Use-VisualStudio {
    if (-not $onWindows) { throw 'The Windows build of FFTW needs Windows with the Visual Studio Build Tools.' }
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Test-Path $vswhere)) { throw 'vswhere.exe was not found. Install the Visual Studio Build Tools with C++.' }
    $studio = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath |
        Select-Object -First 1
    if (-not $studio) { throw 'No C++ compiler was found. Add "Desktop development with C++" to the Visual Studio Build Tools.' }
    $batch = Join-Path $studio 'VC\Auxiliary\Build\vcvars64.bat'
    # A terminal opened by another Visual Studio carries its settings, which would send the batch file to the wrong place
    Get-ChildItem env: | Where-Object { $_.Name -match '^(VSCMD_|__VSCMD_|VSINSTALLDIR$|DevEnvDir$|VCToolsInstallDir$|VCINSTALLDIR$|INCLUDE$|LIB$|LIBPATH$)' } |
        ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, $null) }
    $env:PATH = "$(Split-Path $vswhere);$env:PATH"
    foreach ($line in cmd /c "`"$batch`" >nul 2>nul & set") {
        $name, $value = $line -split '=', 2
        if ($name -and $null -ne $value) { [Environment]::SetEnvironmentVariable($name, $value) }
    }
    if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) { throw "The C++ compiler could not be started from $studio." }
}

# Makes one library in $Folder. $Options are added to those that every system shares.
function Build-Library([string] $Folder, [string[]] $Options) {
    if (Test-Path $Folder) { Remove-Item $Folder -Recurse -Force }
    Invoke-Tool $cmake (@(
        '-S', $source, '-B', $Folder, '-G', 'Ninja', "-DCMAKE_MAKE_PROGRAM=$ninja",
        '-DCMAKE_BUILD_TYPE=Release', '-DENABLE_FLOAT=ON', '-DBUILD_TESTS=OFF', '-DBUILD_SHARED_LIBS=ON',
        '-DCMAKE_POLICY_VERSION_MINIMUM=3.5', "-DCMAKE_PROJECT_INCLUDE=$(Join-Path $PSScriptRoot 'short-paths.cmake')"
    ) + $Options)
    Invoke-Tool $cmake @('--build', $Folder)
}

# Every function we call is there, and the file does not name the folder it was built in. $Before is what the system puts
# before the name of a function: "_" on Apple's.
function Test-Library([string] $File, [object[]] $Exports, [string] $Before = '') {
    $name = Split-Path $File -Leaf
    $text = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($File)).Replace('\', '/')
    if ($text.Contains($source.Replace('\', '/'))) { throw "$name contains the name of the folder it was built in." }
    foreach ($function in $functions) {
        if (-not ($Exports | Where-Object { $_ -match "\s$Before$function\s*$" })) { throw "$name does not export $function." }
    }
}

# One library for one of Apple's systems and one processor. $Platform is the system's name inside the file: a library for
# macOS would look right in every other way, but no Mac Catalyst app could load it.
function Build-AppleLibrary([string] $Platform, [string] $Sdk, [string] $Cpu, [string[]] $Options) {
    $folder = Join-Path $build "$Platform-$Cpu"
    $Options += "-DCMAKE_OSX_SYSROOT=$Sdk", "-DCMAKE_OSX_ARCHITECTURES=$Cpu", '-DCMAKE_MACOSX_RPATH=ON',
        '-DCMAKE_SHARED_LINKER_FLAGS=-Wl,-headerpad_max_install_names'
    if ($Cpu -eq 'x86_64') { $Options += '-DENABLE_SSE=ON', '-DENABLE_SSE2=ON' }
    Build-Library $folder $Options

    # Beside the file there are links with other versions in their names
    $built = Get-ChildItem $folder -Recurse -Filter 'libfftw3f*.dylib' | Where-Object { -not $_.LinkType } | Select-Object -First 1
    if (-not $built) { throw "The build for $Platform ($Cpu) made no library." }
    $library = Join-Path $folder 'fftw3f'
    Copy-Item $built.FullName $library
    Invoke-Tool 'strip' @('-x', $library)

    $system = & xcrun vtool -show-build $library
    if (-not ($system | Where-Object { $_ -match "^\s*platform\s+$Platform\s*$" })) {
        throw "The library for $Platform ($Cpu) is for another system:`n$($system -join "`n")"
    }
    Test-Library $library (& nm -gU $library) '_'
    $library
}

# Joins the libraries for several processors in one file, which says under which name it is loaded.
function Join-AppleLibrary([string[]] $Libraries, [string] $Name, [string] $File) {
    if ($Libraries.Count -eq 1) { Copy-Item $Libraries[0] $File -Force }
    else { Invoke-Tool 'lipo' (@('-create') + $Libraries + @('-output', $File)) }
    Invoke-Tool 'install_name_tool' @('-id', $Name, $File)
}

# Wraps libraries as fftw3f.framework, the only form in which an iPhone app may bring its own.
function New-Framework([string] $Folder, [string[]] $Libraries, [string] $Platform, [string] $OldestSystem) {
    $framework = Join-Path $Folder 'fftw3f.framework'
    $onMac = $Platform -eq 'MacOSX'
    # On a Mac the contents are in a folder for their version, with links to them
    $version1 = if ($onMac) { Join-Path $framework 'Versions/A' } else { $framework }
    $resources = if ($onMac) { Join-Path $version1 'Resources' } else { $framework }
    New-Item -ItemType Directory -Force $resources | Out-Null
    $name = if ($onMac) { '@rpath/fftw3f.framework/Versions/A/fftw3f' } else { '@rpath/fftw3f.framework/fftw3f' }
    Join-AppleLibrary $Libraries $name (Join-Path $version1 'fftw3f')
    [IO.File]::WriteAllText((Join-Path $resources 'Info.plist'), @"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleExecutable</key><string>fftw3f</string>
  <key>CFBundleIdentifier</key><string>space.visualizationplayground.fftw3f</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>fftw3f</string>
  <key>CFBundlePackageType</key><string>FMWK</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>CFBundleSupportedPlatforms</key><array><string>$Platform</string></array>
  $OldestSystem
</dict>
</plist>
"@)
    if ($onMac) {
        Invoke-Tool 'ln' @('-s', 'A', (Join-Path $framework 'Versions/Current'))
        Invoke-Tool 'ln' @('-s', 'Versions/Current/fftw3f', (Join-Path $framework 'fftw3f'))
        Invoke-Tool 'ln' @('-s', 'Versions/Current/Resources', (Join-Path $framework 'Resources'))
    }
    # Signed for this computer only: the build of the app signs it again
    Invoke-Tool 'codesign' @('--force', '--sign', '-', $framework)
    $framework
}

# Without the whole of Xcode there is no SDK for the iPhone; this says so before the download.
if ($Target -eq 'apple') { Invoke-Tool 'xcodebuild' @('-version') }

# 1. The source: downloaded once, and checked every time.
New-Item -ItemType Directory -Force $sourceFolder | Out-Null
$archive = Join-Path $sourceFolder "fftw-$version.tar.gz"
if (-not (Test-Path $archive)) {
    Write-Host "Downloading FFTW $version"
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest "https://fftw.org/pub/fftw/fftw-$version.tar.gz" -OutFile $archive -UseBasicParsing
}
$hash = (Get-FileHash $archive -Algorithm SHA256).Hash
if ($hash -ne $sha256) {
    Remove-Item $archive
    throw "The downloaded FFTW has the wrong SHA-256 ($hash). It was deleted."
}
if (-not (Test-Path (Join-Path $source 'CMakeLists.txt'))) {
    Push-Location $sourceFolder
    try {
        # Windows' own tar: the one of Git Bash takes "C:" for the name of a computer
        $tar = if ($onWindows) { Join-Path $env:SystemRoot 'System32\tar.exe' } else { 'tar' }
        Invoke-Tool $tar @('-xzf', "fftw-$version.tar.gz")
    }
    finally { Pop-Location }
}

# 2. The build. FFTW asks for CMake 3.0, which CMake 4 refuses without the policy setting.
# Two oddities of FFTW's CMake file: it still calls 3.3.11 "3.3.10", so that is what the library says; and it tests
# SSE2 with a flag that Microsoft's 64-bit compiler does not know, so the Windows file has no hand-written SSE2 code.
$cmake = Find-BuildTool 'cmake'
$ninja = Find-BuildTool 'ninja'
if ($forApple) {
    if (Test-Path $build) { Remove-Item $build -Recurse -Force }
    New-Item -ItemType Directory -Force $build, $out | Out-Null
    $both = 'arm64', 'x86_64'
    if ($Target -eq 'macos') {
        $libraries = $both | ForEach-Object { Build-AppleLibrary 'MACOS' 'macosx' $_ @("-DCMAKE_OSX_DEPLOYMENT_TARGET=$macVersion") }
        $result = Join-Path $out 'libfftw3f.dylib'
        Join-AppleLibrary $libraries '@rpath/libfftw3f.dylib' $result
        Invoke-Tool 'codesign' @('--force', '--sign', '-', $result)
    }
    else {
        $ios = '-DCMAKE_SYSTEM_NAME=iOS', "-DCMAKE_OSX_DEPLOYMENT_TARGET=$iosVersion"
        $phone = @(Build-AppleLibrary 'IOS' 'iphoneos' 'arm64' $ios)
        $simulator = $both | ForEach-Object { Build-AppleLibrary 'IOSSIMULATOR' 'iphonesimulator' $_ $ios }
        # CMake does not know Mac Catalyst: the compiler is told, and CMake must then name no system version of its own
        $mac = $both | ForEach-Object {
            Build-AppleLibrary 'MACCATALYST' 'macosx' $_ @('-DCMAKE_OSX_DEPLOYMENT_TARGET=', "-DCMAKE_C_FLAGS=-target $_-apple-ios$iosVersion-macabi")
        }
        $oldestIos = "<key>MinimumOSVersion</key><string>$iosVersion</string>"
        $frameworks = @(
            New-Framework (Join-Path $build 'phone') $phone 'iPhoneOS' $oldestIos
            New-Framework (Join-Path $build 'simulator') $simulator 'iPhoneSimulator' $oldestIos
            New-Framework (Join-Path $build 'mac') $mac 'MacOSX' "<key>LSMinimumSystemVersion</key><string>$macVersion</string>"
        )
        $result = Join-Path $out 'fftw3f.xcframework'
        if (Test-Path $result) { Remove-Item $result -Recurse -Force }
        Invoke-Tool 'xcodebuild' (@('-create-xcframework') + ($frameworks | ForEach-Object { '-framework', $_ }) + @('-output', $result))
    }
    Write-Host "FFTW $version for ${Target}: $result"
    return
}
$options = @()
if ($Target -ne 'android-arm64') { $options += '-DENABLE_SSE=ON', '-DENABLE_SSE2=ON' }
if ($Target -eq 'windows') {
    Use-VisualStudio
}
else {
    $ndk = Find-Ndk
    $abi = if ($Target -eq 'android-arm64') { 'arm64-v8a' } else { 'x86_64' }
    $options += "-DCMAKE_TOOLCHAIN_FILE=$(Join-Path $ndk 'build/cmake/android.toolchain.cmake')", "-DANDROID_ABI=$abi",
        '-DANDROID_PLATFORM=android-24', '-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON'
}
Build-Library $build $options

# 3. The result, checked: every function we call is there, and Android's pages are 16 KB.
New-Item -ItemType Directory -Force $out | Out-Null
$name = if ($Target -eq 'windows') { 'fftw3f.dll' } else { 'libfftw3f.so' }
$result = Join-Path $out $name
$built = Get-ChildItem $build -Recurse -Filter $name | Select-Object -First 1
if (-not $built) { throw "The build made no $name." }
Copy-Item $built.FullName $result -Force

if ($Target -eq 'windows') {
    $exports = & dumpbin.exe /nologo /exports $result
}
else {
    $tools = Get-ChildItem (Join-Path $ndk 'toolchains/llvm/prebuilt') -Directory | Select-Object -First 1
    $bin = Join-Path $tools.FullName 'bin'
    Invoke-Tool (Join-Path $bin "llvm-strip$exe") @('--strip-unneeded', $result)
    $readelf = Join-Path $bin "llvm-readelf$exe"
    $exports = & $readelf --dyn-syms --wide $result
    $segments = @(& $readelf -l --wide $result | Where-Object { $_ -match '^\s*LOAD\s' })
    if ($segments.Count -eq 0 -or ($segments | Where-Object { $_ -notmatch '0x4000\s*$' })) {
        throw "$name is not built for 16 KB pages:`n$($segments -join "`n")"
    }
}
Test-Library $result $exports
Write-Host ("FFTW {0} for {1}: {2} ({3:N0} KB)" -f $version, $Target, $result, ((Get-Item $result).Length / 1KB))
