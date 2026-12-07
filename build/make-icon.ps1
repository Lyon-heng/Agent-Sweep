Add-Type -AssemblyName System.Drawing

$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

# 圆角矩形底
$radius = 56
$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$d = $radius * 2
$path.AddArc(0, 0, $d, $d, 180, 90)
$path.AddArc($size - $d, 0, $d, $d, 270, 90)
$path.AddArc($size - $d, $size - $d, $d, $d, 0, 90)
$path.AddArc(0, $size - $d, $d, $d, 90, 90)
$path.CloseFigure()

$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $rect,
  [System.Drawing.Color]::FromArgb(255, 24, 35, 50),
  [System.Drawing.Color]::FromArgb(255, 9, 13, 19),
  135
)
$g.FillPath($grad, $path)

# 圆环
$ringRect = New-Object System.Drawing.Rectangle(58, 58, 140, 140)
$ringBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $ringRect,
  [System.Drawing.Color]::FromArgb(255, 74, 222, 128),
  [System.Drawing.Color]::FromArgb(255, 22, 163, 74),
  45
)
$pen = New-Object System.Drawing.Pen($ringBrush, 24)
$pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$g.DrawArc($pen, $ringRect, 32, 288)

# 缺口处的圆点
$cx = 128.0
$cy = 128.0
$rr = 70.0
$angle = 352 * [Math]::PI / 180
$dotX = $cx + $rr * [Math]::Cos($angle)
$dotY = $cy + $rr * [Math]::Sin($angle)
$dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 134, 239, 172))
$g.FillEllipse($dotBrush, [float]($dotX - 17), [float]($dotY - 17), 34, 34)

$g.Dispose()
$pngPath = Join-Path $PSScriptRoot 'icon-256.png'
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# 打包为 ICO（256x256 PNG 载荷）
$png = [System.IO.File]::ReadAllBytes($pngPath)
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]1)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]32)
$bw.Write([UInt32]$png.Length)
$bw.Write([UInt32]22)
$bw.Write($png)
$bw.Flush()
$icoPath = Join-Path $PSScriptRoot 'icon.ico'
[System.IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
$bw.Dispose()
Write-Output "icon written: $icoPath"
