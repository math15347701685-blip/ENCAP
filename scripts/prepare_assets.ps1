param(
    [Parameter(Mandatory = $true)]
    [string]$V431PdfPath,
    [string]$V12FigsDir = "",
    [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

Add-Type -AssemblyName System.Drawing

$v12Dst = Join-Path $ProjectRoot "protocols\assets\v12"
$v431Dst = Join-Path $ProjectRoot "protocols\assets\v431"
$tmpPages = Join-Path ([System.IO.Path]::GetTempPath()) "encap_v431_pages"

New-Item -ItemType Directory -Force $v12Dst, $v431Dst, $tmpPages | Out-Null

# 1. Optional: copy locally prepared v1.2 figure PNGs
if ($V12FigsDir -and (Test-Path $V12FigsDir)) {
    Copy-Item -Force (Join-Path $V12FigsDir "*.png") $v12Dst
    Write-Output ("Copied v12 figs: " + (Get-ChildItem $v12Dst -Filter "*.png").Count)
}

# 2. Render v4.3.1 scenario pages (PDF pages 21..28) at 150 DPI and crop cleanly (requires pdftoppm)
if (-not (Test-Path $V431PdfPath)) {
    throw "PDF not found: $V431PdfPath"
}
pdftoppm -png -r 150 -f 21 -l 28 $V431PdfPath (Join-Path $tmpPages "p")
$scale = 150.0 / 72.0

function Crop-V431 {
    param([int]$Page, [string]$OutName, [double]$Y1Pt, [double]$Y2Pt)
    $pFile = Join-Path $tmpPages ("p-{0}.png" -f $Page)
    $src = [System.Drawing.Bitmap]::new($pFile)
    try {
        $rx1 = [int](35 * $scale); $rx2 = [int](560 * $scale)
        $ry1 = [Math]::Max(0, [int]($Y1Pt * $scale))
        $ry2 = [Math]::Min($src.Height, [int]($Y2Pt * $scale))
        $minX = $rx2; $maxX = $rx1; $minY = $ry2; $maxY = $ry1; $found = $false
        for ($y = $ry1; $y -lt $ry2; $y += 2) {
            for ($x = $rx1; $x -lt $rx2; $x += 2) {
                $c = $src.GetPixel($x, $y)
                if ($c.R -lt 248 -or $c.G -lt 248 -or $c.B -lt 248) {
                    if ($x -lt $minX) { $minX = $x }
                    if ($x -gt $maxX) { $maxX = $x }
                    if ($y -lt $minY) { $minY = $y }
                    if ($y -gt $maxY) { $maxY = $y }
                    $found = $true
                }
            }
        }
        if ($found) {
            $rx1 = [Math]::Max(0, $minX - 8); $ry1 = [Math]::Max(0, $minY - 8)
            $rx2 = [Math]::Min($src.Width, $maxX + 8); $ry2 = [Math]::Min($src.Height, $maxY + 8)
        }
        $rect = [System.Drawing.Rectangle]::new($rx1, $ry1, ($rx2 - $rx1), ($ry2 - $ry1))
        $dst = $src.Clone($rect, $src.PixelFormat)
        try {
            $outPath = Join-Path $v431Dst $OutName
            $dst.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
            Write-Output ("OK v431 {0,-18} {1}x{2}" -f $OutName, $rect.Width, $rect.Height)
        } finally { $dst.Dispose() }
    } finally { $src.Dispose() }
}

Crop-V431 -Page 21 -OutName "fig_8_1_ccrs.png" -Y1Pt 510 -Y2Pt 648
Crop-V431 -Page 22 -OutName "fig_8_2_ccrm.png" -Y1Pt 135 -Y2Pt 270
Crop-V431 -Page 22 -OutName "fig_8_3_ccrb.png" -Y1Pt 450 -Y2Pt 548
Crop-V431 -Page 23 -OutName "fig_8_4_ccftap.png" -Y1Pt 200 -Y2Pt 398
Crop-V431 -Page 25 -OutName "fig_8_7_cccscp.png" -Y1Pt 65 -Y2Pt 292
Crop-V431 -Page 26 -OutName "fig_8_9_scp_stop.png" -Y1Pt 65 -Y2Pt 384
Crop-V431 -Page 27 -OutName "fig_8_10_ccfhos.png" -Y1Pt 495 -Y2Pt 665
Crop-V431 -Page 28 -OutName "fig_8_11_ccfhol.png" -Y1Pt 65 -Y2Pt 190
