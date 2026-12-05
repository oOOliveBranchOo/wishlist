Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '..\icons'
if (!(Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }

foreach ($size in @(192, 512)) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.PixelOffsetMode = 'HighQuality'
  $g.TextRenderingHint = 'AntiAliasGridFit'

  $g.Clear([System.Drawing.Color]::FromArgb(255, 207, 220, 245))
  $pad = [int]($size * 0.17)
  $bw = $size - $pad * 2
  $bh = [int]($size * 0.55)
  $by = [int]($size * 0.22)
  $cream = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 253, 249, 246))
  $g.FillRectangle($cream, $pad, $by, $bw, $bh)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 36, 71, 143)), ([float]($size * 0.018))
  $g.DrawRectangle($pen, $pad, $by, $bw, $bh)

  $font = New-Object System.Drawing.Font ('Georgia', [single]($size * 0.28), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $rose = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 217, 127, 192))
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = 'Center'
  $sf.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF 0, ([single]($size * 0.04)), $size, $size
  $g.DrawString([char]0x2726, $font, $rose, $rect, $sf)

  $path = Join-Path $dir ("icon-$size.png")
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Output "Created $path"
}
