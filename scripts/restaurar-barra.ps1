# Emergencia: vuelve a mostrar la barra de tareas de Windows si la app se cerró
# de golpe (por ejemplo, al detener `npm run tauri dev`) y la dejó oculta.
# Uso:  .\scripts\restaurar-barra.ps1

Add-Type -Name Barra -Namespace Restaurar -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
[DllImport("user32.dll")]
public static extern bool ShowWindow(IntPtr h, int cmd);
[StructLayout(LayoutKind.Sequential)]
public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public int l, t, r, b; public IntPtr lParam; }
[DllImport("shell32.dll")]
public static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);
'@

$marker = Join-Path $env:APPDATA "Mareola\taskbar-hidden"
# Versiones anteriores guardaban el marcador en otra carpeta.
if (-not (Test-Path $marker)) { $marker = Join-Path $env:APPDATA "dynamic-island\taskbar-hidden" }
$original = 2  # ABS_ALWAYSONTOP = barra siempre visible
if (Test-Path $marker) { $original = [int](Get-Content $marker -Raw).Trim() }

$tray = [Restaurar.Barra]::FindWindowEx([IntPtr]::Zero, [IntPtr]::Zero, "Shell_TrayWnd", $null)
$abd = New-Object Restaurar.Barra+APPBARDATA
$abd.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($abd)
$abd.hWnd = $tray
$abd.lParam = [IntPtr]$original
[Restaurar.Barra]::SHAppBarMessage(0xA, [ref]$abd) | Out-Null  # ABM_SETSTATE

[Restaurar.Barra]::ShowWindow($tray, 8) | Out-Null  # SW_SHOWNA
$after = [IntPtr]::Zero
while (($h = [Restaurar.Barra]::FindWindowEx([IntPtr]::Zero, $after, "Shell_SecondaryTrayWnd", $null)) -ne [IntPtr]::Zero) {
    [Restaurar.Barra]::ShowWindow($h, 8) | Out-Null
    $after = $h
}

if (Test-Path $marker) { Remove-Item $marker }
Write-Host "Barra de tareas restaurada."
