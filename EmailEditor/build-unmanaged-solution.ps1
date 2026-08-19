[CmdletBinding()]
param(
    [string]$Configuration = "Release",
    [string]$PublisherName = "DTS",
    [string]$PublisherPrefix = "dts"
)

$ErrorActionPreference = "Stop"

$EmailEditorDirectory = if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    (Get-Location).Path
}
else {
    $PSScriptRoot
}
$PcfProject = Join-Path $EmailEditorDirectory "EmailEditor.pcfproj"
$SolutionDirectory = Join-Path $EmailEditorDirectory "Solution\EmailEditorPCF"
$SolutionProject = Join-Path $SolutionDirectory "EmailEditorPCF.cdsproj"
$SolutionXml = Join-Path $SolutionDirectory "src\Other\Solution.xml"
$OutputZip = Join-Path $SolutionDirectory "bin\$Configuration\EmailEditorPCF.zip"

function Invoke-NativeCommand {
    param(
        [Parameter(Mandatory)]
        [scriptblock]$Command,

        [Parameter(Mandatory)]
        [string]$Description
    )

    Write-Host "`n$Description" -ForegroundColor Cyan
    & $Command

    if ($LASTEXITCODE -ne 0) {
        throw "$Description failed with exit code $LASTEXITCODE."
    }
}

if (-not (Get-Command pac -ErrorAction SilentlyContinue)) {
    throw "PAC CLI was not found. Install it with: dotnet tool install --global Microsoft.PowerApps.CLI.Tool"
}

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    throw ".NET SDK was not found."
}

if (-not (Test-Path -LiteralPath $PcfProject)) {
    throw "PCF project not found: $PcfProject"
}

# Create the PAC solution project if it does not exist.
if (-not (Test-Path -LiteralPath $SolutionProject)) {
    $SolutionParent = Split-Path -Parent $SolutionDirectory
    New-Item -ItemType Directory -Path $SolutionParent -Force | Out-Null

    Push-Location $EmailEditorDirectory
    try {
        Invoke-NativeCommand `
            -Description "Creating the Dataverse solution with PAC CLI..." `
            -Command {
                pac solution init `
                    --publisher-name $PublisherName `
                    --publisher-prefix $PublisherPrefix `
                    --outputDirectory "Solution\EmailEditorPCF"
            }
    }
    finally {
        Pop-Location
    }
}

# Add the PCF reference if it is not already present.
$ProjectText = Get-Content -LiteralPath $SolutionProject -Raw
if ($ProjectText -notmatch [regex]::Escape("..\..\EmailEditor.pcfproj")) {
    Push-Location $SolutionDirectory
    try {
        Invoke-NativeCommand `
            -Description "Adding the PCF project reference..." `
            -Command {
                pac solution add-reference --path "..\..\EmailEditor.pcfproj"
            }
    }
    finally {
        Pop-Location
    }
}
else {
    Write-Host "PCF project reference already exists." -ForegroundColor DarkGray
}

# Force the MSBuild package output to unmanaged.
[xml]$ProjectDocument = Get-Content -LiteralPath $SolutionProject
$ProjectNamespace = $ProjectDocument.Project.NamespaceURI
$NamespaceManager = New-Object System.Xml.XmlNamespaceManager($ProjectDocument.NameTable)
$NamespaceManager.AddNamespace("msb", $ProjectNamespace)

$PackageTypeNode = $ProjectDocument.SelectSingleNode(
    "//msb:SolutionPackageType",
    $NamespaceManager
)

if ($null -eq $PackageTypeNode) {
    $PropertyGroup = $ProjectDocument.SelectSingleNode(
        "//msb:PropertyGroup[msb:SolutionRootPath]",
        $NamespaceManager
    )

    if ($null -eq $PropertyGroup) {
        throw "Could not locate the solution property group in $SolutionProject"
    }

    $PackageTypeNode = $ProjectDocument.CreateElement(
        "SolutionPackageType",
        $ProjectNamespace
    )
    $PackageTypeNode.InnerText = "Unmanaged"
    [void]$PropertyGroup.AppendChild($PackageTypeNode)
}
else {
    $PackageTypeNode.InnerText = "Unmanaged"
}

$ProjectDocument.Save($SolutionProject)

# Ensure the source solution manifest is also marked unmanaged.
if (-not (Test-Path -LiteralPath $SolutionXml)) {
    throw "Solution.xml was not found: $SolutionXml"
}

[xml]$SolutionDocument = Get-Content -LiteralPath $SolutionXml
$ManagedNode = $SolutionDocument.ImportExportXml.SolutionManifest.Managed

if ($null -eq $ManagedNode) {
    throw "The Managed element was not found in Solution.xml."
}

$SolutionDocument.ImportExportXml.SolutionManifest.Managed = "0"
$SolutionDocument.Save($SolutionXml)

# Restore and build the PCF plus unmanaged solution package.
Push-Location $SolutionDirectory
try {
    Invoke-NativeCommand `
        -Description "Restoring dependencies..." `
        -Command {
            dotnet restore "EmailEditorPCF.cdsproj"
        }

    Invoke-NativeCommand `
        -Description "Building the unmanaged solution..." `
        -Command {
            dotnet build `
                "EmailEditorPCF.cdsproj" `
                --configuration $Configuration `
                --no-restore
        }
}
finally {
    Pop-Location
}

if (-not (Test-Path -LiteralPath $OutputZip)) {
    throw "The build succeeded but the solution ZIP was not found: $OutputZip"
}

# Inspect the packaged manifests.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Archive = [System.IO.Compression.ZipFile]::OpenRead($OutputZip)

try {
    $SolutionEntry = $Archive.GetEntry("solution.xml")
    $ControlEntry = $Archive.Entries |
        Where-Object { $_.FullName -like "Controls/*/ControlManifest.xml" } |
        Select-Object -First 1

    if ($null -eq $SolutionEntry) {
        throw "The package does not contain solution.xml."
    }

    if ($null -eq $ControlEntry) {
        throw "The package does not contain a PCF ControlManifest.xml."
    }

    $Reader = New-Object System.IO.StreamReader($SolutionEntry.Open())
    try {
        [xml]$PackagedSolution = $Reader.ReadToEnd()
    }
    finally {
        $Reader.Dispose()
    }

    $Reader = New-Object System.IO.StreamReader($ControlEntry.Open())
    try {
        [xml]$PackagedControl = $Reader.ReadToEnd()
    }
    finally {
        $Reader.Dispose()
    }
}
finally {
    $Archive.Dispose()
}

$Managed = [string]$PackagedSolution.ImportExportXml.SolutionManifest.Managed
$SolutionVersion = [string]$PackagedSolution.ImportExportXml.SolutionManifest.Version
$ControlVersion = [string]$PackagedControl.manifest.control.version

if ($Managed -ne "0") {
    throw "Verification failed: the generated solution is not unmanaged."
}

if ([string]::IsNullOrWhiteSpace($OutputZip)) {
    throw "Output path was not initialized. Run the complete .ps1 file instead of executing only selected lines."
}

$File = Get-Item -LiteralPath $OutputZip
$Hash = Get-FileHash -LiteralPath $File.FullName -Algorithm SHA256

Write-Host "`nUnmanaged solution built successfully." -ForegroundColor Green
Write-Host "ZIP:              $($File.FullName)"
Write-Host "Size:             $($File.Length) bytes"
Write-Host "Solution version: $SolutionVersion"
Write-Host "Control version:  $ControlVersion"
Write-Host "SHA-256:          $($Hash.Hash)"
