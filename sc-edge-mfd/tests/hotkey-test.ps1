# Presses Ctrl+Alt+E twice and reports where the cursor went (main -> Edge -> back).
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class HK { [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  public static void CtrlAltE() { keybd_event(0x11,0,0,UIntPtr.Zero); keybd_event(0x12,0,0,UIntPtr.Zero); keybd_event(0x45,0,0,UIntPtr.Zero);
    keybd_event(0x45,0,2,UIntPtr.Zero); keybd_event(0x12,0,2,UIntPtr.Zero); keybd_event(0x11,0,2,UIntPtr.Zero); } }
'@
$start = [System.Windows.Forms.Cursor]::Position
"start:        $start"
[HK]::CtrlAltE(); Start-Sleep -Milliseconds 400
"after 1st:    " + [System.Windows.Forms.Cursor]::Position
[HK]::CtrlAltE(); Start-Sleep -Milliseconds 400
"after 2nd:    " + [System.Windows.Forms.Cursor]::Position
