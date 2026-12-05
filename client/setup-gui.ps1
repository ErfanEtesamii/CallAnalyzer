
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$ErrLog = Join-Path $env:TEMP 'ca-setup-error.log'
function Show-Fatal($e) {
  try { [IO.File]::WriteAllText($ErrLog, (($e | Out-String)), (New-Object Text.UTF8Encoding($true))) } catch { }
  [void][System.Windows.Forms.MessageBox]::Show("نصب‌کننده با خطا مواجه شد.`n`n" + ($e.Exception.Message) + "`n`nجزئیات: $ErrLog", 'نصب تحلیل تماس', 'OK', 'Error', 'Button1', 'RtlReading, RightAlign')
}
trap { Show-Fatal $_; exit 1 }
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Join-Path $env:LOCALAPPDATA 'CallAnalyzer'; $Ext = Join-Path $Root 'ext'
$font = 'Tahoma'
$f = New-Object Windows.Forms.Form
$f.Text = 'نصب تحلیل تماس فراز هنر'; $f.ClientSize = New-Object Drawing.Size(440, 420)
$f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false
$f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true; $f.BackColor = [Drawing.Color]::White; $f.Font = New-Object Drawing.Font($font, 10)
$img = [Drawing.Image]::FromFile((Join-Path $Here 'logo.png'))
try { $f.Icon = [Drawing.Icon]::FromHandle(([Drawing.Bitmap]$img).GetHicon()) } catch { }
$pic = New-Object Windows.Forms.PictureBox; $pic.Image = $img; $pic.SizeMode = 'Zoom'; $pic.Size = New-Object Drawing.Size(120, 120); $pic.Location = New-Object Drawing.Point(160, 18); $f.Controls.Add($pic)
function Add-Label($text, $y, $size, $bold, $color, $h) {
  $l = New-Object Windows.Forms.Label; $l.Text = $text; $l.AutoSize = $false; $l.TextAlign = 'MiddleCenter'
  $l.Location = New-Object Drawing.Point(20, $y); $l.Size = New-Object Drawing.Size(400, $h)
  $st = if ($bold) { [Drawing.FontStyle]::Bold } else { [Drawing.FontStyle]::Regular }
  $l.Font = New-Object Drawing.Font($font, $size, $st); $l.ForeColor = $color; $f.Controls.Add($l); return $l
}
$null = Add-Label 'تحلیل تماس فراز هنر' 146 15 $true ([Drawing.Color]::FromArgb(16, 29, 56)) 34
$status = Add-Label 'برای نصب افزونه روی این کامپیوتر، دکمه‌ی زیر را بزنید.' 186 10 $false ([Drawing.Color]::FromArgb(90, 98, 115)) 70
$bar = New-Object Windows.Forms.ProgressBar; $bar.Style = 'Marquee'; $bar.MarqueeAnimationSpeed = 30; $bar.Visible = $false
$bar.Location = New-Object Drawing.Point(70, 266); $bar.Size = New-Object Drawing.Size(300, 8); $f.Controls.Add($bar)
$btn = New-Object Windows.Forms.Button; $btn.Text = 'نصب'; $btn.Size = New-Object Drawing.Size(180, 44); $btn.Location = New-Object Drawing.Point(130, 290)
$btn.FlatStyle = 'Flat'; $btn.FlatAppearance.BorderSize = 0; $btn.BackColor = [Drawing.Color]::FromArgb(15, 138, 125); $btn.ForeColor = [Drawing.Color]::White
$btn.Font = New-Object Drawing.Font($font, 11, [Drawing.FontStyle]::Bold); $btn.Cursor = 'Hand'; $f.Controls.Add($btn)
$line = New-Object Windows.Forms.Label; $line.BackColor = [Drawing.Color]::FromArgb(230, 232, 238); $line.Location = New-Object Drawing.Point(40, 356); $line.Size = New-Object Drawing.Size(360, 1); $f.Controls.Add($line)
$null = Add-Label 'Created by Erfan Etesami' 362 9 $true ([Drawing.Color]::FromArgb(70, 78, 95)) 22
$lk = New-Object Windows.Forms.LinkLabel; $lk.Text = 'linkedin.com/in/erfanetesamii'; $lk.RightToLeft = 'No'; $lk.TextAlign = 'MiddleCenter'
$lk.Location = New-Object Drawing.Point(20, 384); $lk.Size = New-Object Drawing.Size(400, 22); $lk.Font = New-Object Drawing.Font($font, 8.5)
$lk.LinkColor = [Drawing.Color]::FromArgb(110, 118, 135); $lk.LinkBehavior = 'HoverUnderline'
$lk.Add_LinkClicked({ Start-Process 'https://www.linkedin.com/in/erfanetesamii/' }); $f.Controls.Add($lk)

$script:done = $false
$btn.Add_Click({ try {
  if ($script:done) { $f.Close(); return }
  $btn.Enabled = $false; $bar.Visible = $true; $status.Text = 'در حال نصب… (حدود یک دقیقه)'
  $out = Join-Path $env:TEMP 'ca-install.out'; $errf = Join-Path $env:TEMP 'ca-install.err'
  $p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $errf -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $Here 'install.ps1') + '"')
  while (-not $p.HasExited) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 80 }
  $p.WaitForExit(); $bar.Visible = $false
  if (($null -ne $p.ExitCode -and $p.ExitCode -ne 0) -or -not (Test-Path (Join-Path $Ext 'manifest.json'))) {
    $status.ForeColor = [Drawing.Color]::FromArgb(184, 58, 53)
    $why = ''
    foreach ($fl in $errf, $out) { if (-not $why) { try { $why = ((Get-Content $fl -Tail 4 -Encoding UTF8 -ErrorAction Stop) -join "`n").Trim() } catch { } } }
    if ($why.Length -gt 380) { $why = $why.Substring($why.Length - 380) }
    $status.Text = "نصب کامل نشد.`n" + $why + "`nجزئیات: $errf"
    $status.Font = New-Object Drawing.Font($font, 9)
    $btn.Text = 'تلاش دوباره'; $btn.Enabled = $true; return
  }
  try { Set-Clipboard -Value $Ext } catch { }
  foreach ($b in "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") {
    if (Test-Path $b) { Start-Process $b 'chrome://extensions'; break }
  }
  $status.ForeColor = [Drawing.Color]::FromArgb(15, 138, 125)
  $status.Text = "نصب انجام شد ✓ (مسیر افزونه کپی شده است)`nدر صفحه‌ی بازشده‌ی Chrome دکمه‌ی «Load unpacked» را بزنید، Ctrl+V کنید و Select Folder."
  $script:done = $true; $btn.Text = 'بستن'; $btn.Enabled = $true
} catch { $bar.Visible = $false; $btn.Enabled = $true; Show-Fatal $_ } })
[void]$f.ShowDialog()
