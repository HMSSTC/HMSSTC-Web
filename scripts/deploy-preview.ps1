param(
    [string]$RepositoryRoot = 'C:\Users\yukan\Downloads\HMSSTC-Web-main_v1',
    [string]$NasBaseUri = 'https://hmsstc.direct.quickconnect.to:5001',
    [string]$RemoteRoot = '/web/draft',
    [switch]$VerifyOnly
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$previousCertificateValidator = [Net.ServicePointManager]::ServerCertificateValidationCallback
[Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }

if ($RemoteRoot -ne '/web/draft') {
    throw 'Safety check failed: this script may only deploy to /web/draft.'
}

function Convert-HtmlFragmentToText {
    param([Parameter(Mandatory)][string]$Fragment)
    $text = [regex]::Replace($Fragment, '(?is)<script\b.*?</script>', ' ')
    $text = [regex]::Replace($text, '(?is)<style\b.*?</style>', ' ')
    $text = [regex]::Replace($text, '(?i)<br\s*/?>', "`n")
    $text = [regex]::Replace($text, '(?i)</(?:p|div|dd|dt|li|tr|h[1-6])>', "`n")
    $text = [regex]::Replace($text, '<[^>]+>', ' ')
    return [Net.WebUtility]::HtmlDecode($text).Trim()
}

function Find-HandoverFile {
    param([Parameter(Mandatory)][string]$OutsidePath)
    $outsidePrefix = $OutsidePath.TrimEnd('\') + '\'
    $candidates = Get-ChildItem -LiteralPath 'C:\Users\yukan\Downloads' -Filter 'HMSSTC-Web-*.html' -File -Recurse |
        Where-Object { -not $_.FullName.StartsWith($outsidePrefix, [StringComparison]::OrdinalIgnoreCase) }
    foreach ($candidate in $candidates) {
        $html = [IO.File]::ReadAllText($candidate.FullName)
        if ($html -match 'direct\.quickconnect\.to:5001' -and $html -match 'id="s6"') {
            return $candidate.FullName
        }
    }
    throw 'Unable to locate the local handover HTML file.'
}

function Get-NasCredential {
    param([Parameter(Mandatory)][string]$Path)
    $html = [IO.File]::ReadAllText($Path)
    $nasBlock = [regex]::Match($html, '(?is)<div\s+class="cred">\s*<div\s+class="cred-head">[^<]*\u4e2d\u5fc3\s*NAS.*?</div>\s*<div\s+class="cred-body">(?<body>.*?)</div>\s*</div>')
    if (-not $nasBlock.Success) { throw 'Unable to identify the NAS credential block.' }
    $body = $nasBlock.Groups['body'].Value
    $accountMatch = [regex]::Match($body, '(?is)<dt>\s*\u5e33\u865f\s*</dt>\s*<dd[^>]*>(?<value>.*?)</dd>')
    $passwordMatch = [regex]::Match($body, '(?is)<dt>\s*\u5bc6\u78bc\s*</dt>\s*<dd[^>]*>(?<value>.*?)</dd>')
    if (-not $accountMatch.Success -or -not $passwordMatch.Success) { throw 'The NAS credential fields are incomplete.' }
    return @{
        Account = Convert-HtmlFragmentToText $accountMatch.Groups['value'].Value
        Password = Convert-HtmlFragmentToText $passwordMatch.Groups['value'].Value
    }
}

function ConvertTo-QueryString {
    param([Parameter(Mandatory)][hashtable]$Parameters)
    return ($Parameters.GetEnumerator() | ForEach-Object {
        '{0}={1}' -f [uri]::EscapeDataString([string]$_.Key), [uri]::EscapeDataString([string]$_.Value)
    }) -join '&'
}

function Assert-ApiSuccess {
    param([Parameter(Mandatory)]$Response, [Parameter(Mandatory)][string]$Operation)
    if (-not $Response.success) {
        $code = if ($Response.error -and $Response.error.code) { $Response.error.code } else { 'unknown' }
        throw "$Operation failed (Synology API error $code)."
    }
}

$repo = (Resolve-Path -LiteralPath $RepositoryRoot).Path
$dist = Join-Path $repo 'dist'
if (-not (Test-Path -LiteralPath $dist -PathType Container)) {
    throw "Build output not found: $dist. Run npm run build:draft first."
}

$distPrefix = $dist.TrimEnd('\') + '\'
$deployItems = Get-ChildItem -LiteralPath $dist -Recurse -File | ForEach-Object {
    $relativePath = $_.FullName.Substring($distPrefix.Length).Replace('\', '/')
    $relativeDirectory = [IO.Path]::GetDirectoryName($relativePath).Replace('\', '/')
    $remoteDirectory = if ([string]::IsNullOrEmpty($relativeDirectory)) { $RemoteRoot } else { "$RemoteRoot/$relativeDirectory" }
    $remotePath = "$RemoteRoot/$relativePath"
    if (-not $remotePath.StartsWith("$RemoteRoot/", [StringComparison]::Ordinal)) {
        throw "Unsafe remote path: $remotePath"
    }
    [pscustomobject]@{
        Local = $_.FullName
        Relative = $relativePath
        RemoteDir = $remoteDirectory
        RemotePath = $remotePath
        Length = $_.Length
        IsHtml = $_.Extension -eq '.html'
    }
} | Sort-Object IsHtml, Relative

if ($deployItems.Count -eq 0) { throw 'No build files were found.' }

$handover = Find-HandoverFile -OutsidePath $repo
$credential = Get-NasCredential -Path $handover
$entryUri = "$($NasBaseUri.TrimEnd('/'))/webapi/entry.cgi"
$sessionId = $null

try {
    $loginResponse = Invoke-RestMethod -Uri $entryUri -Method Post -Body @{
        api = 'SYNO.API.Auth'; version = '7'; method = 'login'; account = $credential.Account
        passwd = $credential.Password; session = 'FileStation'; format = 'sid'
    }
    Assert-ApiSuccess -Response $loginResponse -Operation 'NAS login'
    $sessionId = $loginResponse.data.sid
    Write-Host "NAS login succeeded. Preview files: $($deployItems.Count)."

    if (-not $VerifyOnly) {
        $uploaded = 0
        foreach ($item in $deployItems) {
            $uploadUri = "$entryUri`?_sid=$([uri]::EscapeDataString($sessionId))"
            $uploadJson = & curl.exe --insecure --silent --show-error --location --post301 --post302 --post303 --max-time 180 `
                --form-string 'api=SYNO.FileStation.Upload' `
                --form-string 'version=2' `
                --form-string 'method=upload' `
                --form-string "path=$($item.RemoteDir)" `
                --form-string 'create_parents=true' `
                --form-string 'overwrite=true' `
                --form "file=@$($item.Local);type=application/octet-stream" `
                $uploadUri
            if ($LASTEXITCODE -ne 0) { throw "curl upload failed for $($item.RemotePath)." }
            $uploadResponse = $uploadJson | ConvertFrom-Json
            Assert-ApiSuccess -Response $uploadResponse -Operation "Upload $($item.RemotePath)"
            $uploaded++
            if (($uploaded % 10) -eq 0 -or $uploaded -eq $deployItems.Count) {
                Write-Host "Uploaded $uploaded/$($deployItems.Count) files."
            }
        }
    }

    $verified = 0
    foreach ($group in ($deployItems | Group-Object RemoteDir)) {
        $listQuery = ConvertTo-QueryString @{
            api = 'SYNO.FileStation.List'; version = '2'; method = 'list'
            folder_path = '"' + $group.Name + '"'; additional = '["size","time"]'
            limit = '1000'; _sid = $sessionId
        }
        $listResponse = Invoke-RestMethod -Uri "$entryUri`?$listQuery" -Method Get
        Assert-ApiSuccess -Response $listResponse -Operation "Verify $($group.Name)"
        $remoteFiles = @{}
        foreach ($remoteFile in $listResponse.data.files) {
            $remoteFiles[$remoteFile.name] = [long]$remoteFile.additional.size
        }
        foreach ($item in $group.Group) {
            $name = Split-Path -Leaf $item.RemotePath
            if (-not $remoteFiles.ContainsKey($name)) { throw "Remote file not found: $($item.RemotePath)" }
            if ($remoteFiles[$name] -ne $item.Length) {
                throw "Size mismatch for $($item.RemotePath): local $($item.Length), remote $($remoteFiles[$name])."
            }
            $verified++
        }
    }

    Write-Host "Verified $verified/$($deployItems.Count) files under $RemoteRoot."
    if ($VerifyOnly) { Write-Host 'Preview verification completed.' }
    else { Write-Host 'Preview deployment completed.' }
}
finally {
    if ($sessionId) {
        try {
            $logoutResponse = Invoke-RestMethod -Uri $entryUri -Method Post -Body @{
                api = 'SYNO.API.Auth'; version = '7'; method = 'logout'; session = 'FileStation'; _sid = $sessionId
            }
            if ($logoutResponse.success) { Write-Host 'NAS session logged out.' }
        }
        catch { Write-Warning 'Deployment ended, but NAS logout response was abnormal.' }
    }
    $credential.Account = $null
    $credential.Password = $null
    [Net.ServicePointManager]::ServerCertificateValidationCallback = $previousCertificateValidator
}
