# Packs dist/ into release\Generative Visual Studio.exe using the C# compiler that ships with Windows.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$dist = Join-Path $root 'dist'
if (-not (Test-Path "$dist\index.html")) { throw 'dist is missing. Run "npm run build" first.' }
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw 'The .NET Framework 4 compiler was not found on this computer.' }
$release = Join-Path $root 'release'
New-Item -ItemType Directory -Force $release | Out-Null

# Icon: light rays into a bright core, drawn at each size Windows asks for.
Add-Type -AssemblyName System.Drawing
$images = foreach ($s in 16, 32, 48, 256) {
  $b = New-Object Drawing.Bitmap $s, $s
  $g = [Drawing.Graphics]::FromImage($b)
  $g.SmoothingMode = 'AntiAlias'
  $g.ScaleTransform($s / 32, $s / 32)
  $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(3, 3, 31))), 0, 0, 32, 32)
  $rays = @(@(0, 3, 0, 11, '#b43cff'), @(32, 3, 32, 11, '#1626ff'), @(0, 21, 0, 29, '#1626ff'), @(32, 21, 32, 29, '#b43cff'), @(12, 0, 20, 0, '#ff5a14'), @(12, 32, 20, 32, '#ff5a14'))
  foreach ($r in $rays) {
    $pts = [Drawing.PointF[]]@((New-Object Drawing.PointF 16, 16), (New-Object Drawing.PointF $r[0], $r[1]), (New-Object Drawing.PointF $r[2], $r[3]))
    $g.FillPolygon((New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml($r[4]))), $pts)
  }
  $g.FillEllipse([Drawing.Brushes]::White, 11.5, 11.5, 9, 9)
  $g.Dispose()
  $m = New-Object IO.MemoryStream
  $b.Save($m, [Drawing.Imaging.ImageFormat]::Png)
  [pscustomobject]@{ Size = $s; Bytes = $m.ToArray() }
}
$ico = Join-Path $release 'icon.ico'
$w = New-Object IO.BinaryWriter ([IO.File]::Create($ico))
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$images.Count)
$offset = 6 + 16 * $images.Count
foreach ($i in $images) {
  $w.Write([byte]($i.Size % 256)); $w.Write([byte]($i.Size % 256)); $w.Write([uint16]0)
  $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$i.Bytes.Length); $w.Write([uint32]$offset)
  $offset += $i.Bytes.Length
}
foreach ($i in $images) { $w.Write([byte[]]$i.Bytes) }
$w.Close()

$exe = Join-Path $release 'Generative Visual Studio.exe'
$options = @('/nologo', '/target:winexe', '/platform:x64', '/optimize', "/out:`"$exe`"", "/win32icon:`"$ico`"",
  '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Windows.Forms.dll')
Get-ChildItem $dist -Recurse -File | ForEach-Object {
  $options += "/resource:`"$($_.FullName)`",web/$($_.FullName.Substring($dist.Length + 1).Replace('\', '/'))"
}
$options += "`"$PSScriptRoot\Launcher.cs`""
$rsp = Join-Path $release 'build.rsp'
$options | Set-Content $rsp -Encoding utf8
& $csc /noconfig "@$rsp"
$code = $LASTEXITCODE
Remove-Item $rsp, $ico
if ($code) { throw "The compiler failed with exit code $code." }
"Built $exe ({0:N1} MB)" -f ((Get-Item $exe).Length / 1MB)
