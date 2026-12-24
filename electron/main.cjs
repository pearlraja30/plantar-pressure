// Electron Native Desktop Main Process (PPA-SW-TF-001)
const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec, execFile } = require('child_process');
const util = require('util');
const os = require('os');
const execPromise = util.promisify(exec);
const execFilePromise = util.promisify(execFile);

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1080,
    minHeight: 720,
    title: 'Technomind Healthcare - PodoPress Plantar Pressure Analysis System',
    backgroundColor: '#0b1120',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  const distPath = path.join(__dirname, '../dist/index.html');
  const isAdminLaunch = process.argv.some((arg) => arg === '--admin' || arg === '/admin' || arg === '-admin');
  const targetHash = isAdminLaunch ? '#/admin' : '';

  if (app.isPackaged) {
    mainWindow.loadFile(distPath, { hash: targetHash });
  } else if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL + (targetHash ? targetHash : ''));
  } else if (fs.existsSync(distPath)) {
    mainWindow.loadFile(distPath, { hash: targetHash });
  } else {
    mainWindow.loadURL('http://localhost:5200' + (targetHash ? targetHash : ''));
  }

  // Application menu with native CmdOrCtrl+Shift+A Administrator shortcut
  const menuTemplate = [
    {
      label: 'Application',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Security',
      submenu: [
        {
          label: 'Hospital Administrator Console...',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.executeJavaScript(
                `window.dispatchEvent(new CustomEvent('podoload:admin-requested'));`
              );
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  // Disallow any external web navigation inside Electron window (keeps 100% offline & local)
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!navigationUrl.startsWith('file://') && !navigationUrl.includes('localhost:') && !navigationUrl.includes('127.0.0.1:')) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => {
    // Prevent opening unexpected external windows or tabs
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Helper: Execute PowerShell script reliably via temporary .ps1 file
// Supports 64-bit and 32-bit (SysWOW64) execution to transparently bridge 32-bit scanner minidrivers (such as Epson L3210 / Epson Scan 2)
async function runPowerShell(scriptText, timeoutMs = 15000, force32Bit = false) {
  const tempDir = app ? app.getPath('temp') : (process.env.TEMP || process.env.TMP || os.tmpdir());
  const scriptPath = path.join(
    tempDir,
    `podoload_ps_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ps1`
  );

  // Write UTF-8 with BOM (\ufeff) so Windows PowerShell 5.1/7 parses Unicode characters without encoding corruption
  fs.writeFileSync(scriptPath, '\ufeff' + scriptText, 'utf8');

  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const sysWow64Ps = path.join(sysRoot, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const system32Ps = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

  let psExe = 'powershell.exe';
  if (force32Bit && fs.existsSync(sysWow64Ps)) {
    psExe = sysWow64Ps;
  } else if (fs.existsSync(system32Ps)) {
    psExe = system32Ps;
  }

  try {
    return await execFilePromise(
      psExe,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        timeout: timeoutMs,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
      }
    );
  } catch (err) {
    // If powershell.exe is not invokable directly via execFile, fallback to shell exec with -File parameter
    if (fs.existsSync(scriptPath)) {
      try {
        const cmdPrefix = force32Bit && fs.existsSync(sysWow64Ps) ? `"${sysWow64Ps}"` : 'powershell';
        return await execPromise(
          `${cmdPrefix} -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`,
          {
            timeout: timeoutMs,
            maxBuffer: 20 * 1024 * 1024,
            windowsHide: true,
          }
        );
      } catch (fallbackErr) {
        throw fallbackErr || err;
      }
    }
    throw err;
  } finally {
    try {
      if (fs.existsSync(scriptPath)) {
        fs.unlinkSync(scriptPath);
      }
    } catch {}
  }
}

// OS Hardware Scanner Discovery - Pure Real Device Query (Zero Mock/Stale Data)
ipcMain.handle('scanner:enumerate', async () => {
  const devices = [];
  const seenIds = new Set();
  const platform = process.platform;

  if (platform === 'win32') {
    // 1. Query Windows WIA scanners and Win32 installed printers (identifying default printer-cum-scanner)
    try {
      const psScript = `
$output = @{
  scanners = @()
  printers = @()
  defaultPrinter = ""
}

try {
  Get-Service stisvc | Where-Object { $_.Status -ne 'Running' } | Start-Service -ErrorAction SilentlyContinue
} catch {}

function Get-WiaPropVal($obj, $propName, $propId) {
  if (-not $obj -or -not $obj.Properties) { return "" }
  try {
    $val = $obj.Properties.Item($propName).Value
    if ($val) { return [string]$val }
  } catch {}
  try {
    $val = $obj.Properties[$propName].Value
    if ($val) { return [string]$val }
  } catch {}
  try {
    $val = $obj.Properties.Item($propId).Value
    if ($val) { return [string]$val }
  } catch {}
  return ""
}

try {
  $dm = New-Object -ComObject WIA.DeviceManager -ErrorAction SilentlyContinue
  if ($dm -and $dm.DeviceInfos) {
    foreach ($dev in $dm.DeviceInfos) {
      try {
        $devId = [string]$dev.DeviceID
        $devName = Get-WiaPropVal $dev "Name" 7
        if (-not $devName) { $devName = Get-WiaPropVal $dev "Description" 4 }
        $mfg = Get-WiaPropVal $dev "Manufacturer" 3
        if (-not $mfg) { $mfg = "Windows Imaging Device" }
        if ($devName) {
          $output.scanners += @{
            id = $devId
            name = $devName
            manufacturer = $mfg
            interface = "WIA"
            status = "Ready"
            maxDpi = 4800
            isScanner = $true
          }
        }
      } catch {}
    }
  }
} catch {}

try {
  $printers = Get-CimInstance Win32_Printer -ErrorAction SilentlyContinue
  foreach ($p in $printers) {
    $pname = [string]$p.Name
    if ($pname -match 'Microsoft Print to PDF|Microsoft XPS Document Writer|OneNote|Fax') { continue }
    $isDef = [bool]$p.Default
    $isOffline = [bool]$p.WorkOffline -or ($p.PrinterStatus -eq 7) -or ($p.ExtendedPrinterStatus -eq 7)
    $isConnected = (-not $isOffline)
    $output.printers += @{
      name = $pname
      driverName = [string]$p.DriverName
      portName = [string]$p.PortName
      isDefault = $isDef
      connected = $isConnected
      status = if ($isOffline) { "Offline" } elseif ($p.PrinterStatus -eq 3 -or $p.PrinterStatus -eq 4) { "Ready" } else { "Connected" }
    }
    if ($isDef) {
      $output.defaultPrinter = $pname
    }
  }
} catch {}

try {
  $pnp = Get-CimInstance Win32_PnPEntity | Where-Object { ($_.PNPClass -eq 'Image' -or $_.Service -like '*scan*') -and $_.Present -eq $true -and $_.Status -eq 'OK' } -ErrorAction SilentlyContinue
  foreach ($item in $pnp) {
    $exists = $output.scanners | Where-Object { $_.id -eq $item.DeviceID }
    if (-not $exists) {
      $output.scanners += @{
        id = [string]$item.DeviceID
        name = [string]$item.Name
        manufacturer = [string]$item.Manufacturer
        interface = "WIA"
        connected = $true
        status = "Ready"
        maxDpi = 4800
        isScanner = $true
      }
    }
  }
} catch {}

$output | ConvertTo-Json -Compress -Depth 4
      `;

      let stdoutResult = '';
      try {
        const res64 = await runPowerShell(psScript, 8000, false);
        stdoutResult = (res64 && res64.stdout) ? res64.stdout.trim() : '';
      } catch (e64) {}

      // If 64-bit PowerShell found no WIA scanners, try 32-bit SysWOW64 PowerShell
      // Critical for 32-bit WIA minidrivers (such as Epson L-Series / Epson Scan 2)
      if (!stdoutResult || stdoutResult.includes('"scanners":[]')) {
        try {
          const res32 = await runPowerShell(psScript, 8000, true);
          if (res32 && res32.stdout && !res32.stdout.includes('"scanners":[]')) {
            stdoutResult = res32.stdout.trim();
          }
        } catch (e32) {}
      }

      if (stdoutResult) {
        const parsed = JSON.parse(stdoutResult);
        const rawScanners = Array.isArray(parsed.scanners) ? parsed.scanners : [];
        const rawPrinters = Array.isArray(parsed.printers) ? parsed.printers : [];
        const defaultPrinterName = (parsed.defaultPrinter || '').trim();

        // Add WIA scanner devices
        for (const item of rawScanners) {
          if (item && item.name && !seenIds.has(item.id)) {
            seenIds.add(item.id);
            const isMatchDefault =
              defaultPrinterName &&
              (item.name.toLowerCase().includes(defaultPrinterName.toLowerCase()) ||
                defaultPrinterName.toLowerCase().includes(item.name.toLowerCase()));
            const isDefault = Boolean(isMatchDefault || (!defaultPrinterName && rawScanners.length === 1));

            devices.push({
              id: item.id || 'wia-' + Math.random().toString(36).slice(2, 7),
              name: isDefault ? `${item.name} (Default Printer cum Scanner)` : item.name,
              manufacturer: item.manufacturer || 'Windows Imaging Device',
              interface: 'WIA',
              status: item.status || 'Ready',
              maxDpi: item.maxDpi || 4800,
              isDefault,
              isPrinterScanner: true,
            });
          }
        }

        // Add installed printers (especially default printer-cum-scanner if not already covered)
        for (const p of rawPrinters) {
          const printerId = 'printer-' + (p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '-');
          if (p.name && !seenIds.has(printerId)) {
            // Check if this printer is already represented by a WIA scanner
            const alreadyPresent = devices.some(
              (d) =>
                d.name.toLowerCase().includes(p.name.toLowerCase()) ||
                p.name.toLowerCase().includes(d.name.toLowerCase())
            );
            if (!alreadyPresent) {
              seenIds.add(printerId);
              devices.push({
                id: printerId,
                name: p.isDefault ? `${p.name} (Default Printer cum Scanner)` : `${p.name} (Printer cum Scanner)`,
                manufacturer: p.driverName || 'System Printer',
                interface: 'WIA / Print Scan',
                connected: Boolean(p.connected),
                status: p.status || 'Offline',
                maxDpi: 1200,
                isDefault: Boolean(p.isDefault),
                isPrinterScanner: true,
              });
            }
          }
        }
      }
    } catch (e) {
      console.warn('WIA and Printer enumeration note:', e.message);
    }
  } else if (platform === 'darwin') {
    // 2. Query macOS USB & Printers/Scanners
    try {
      const { stdout } = await execPromise('system_profiler SPPrintersDataType SPUSBDataType -json', { timeout: 3500 });
      if (stdout) {
        const data = JSON.parse(stdout);
        if (Array.isArray(data.SPPrintersDataType)) {
          for (const item of data.SPPrintersDataType) {
            if (item._name && item.status !== 'no_info_found') {
              const isOffline = !item.status || item.status === 'offline' || item.status === 'stopped';
              const id = 'mac-print-' + item._name.toLowerCase().replace(/[^a-z0-9]/g, '-');
              if (!seenIds.has(id)) {
                seenIds.add(id);
                devices.push({
                  id,
                  name: `${item._name} (Printer cum Scanner)`,
                  manufacturer: item.cupsversion || 'macOS ImageCapture / AirScan',
                  interface: 'AirScan/eSCL',
                  connected: !isOffline,
                  status: isOffline ? 'Offline' : 'Ready',
                  maxDpi: 2400,
                  isPrinterScanner: true,
                  isDefault: devices.length === 0,
                });
              }
            }
          }
        }

        const findUsbScanners = (items) => {
          if (!Array.isArray(items)) return;
          for (const u of items) {
            const name = (u._name || '').toLowerCase();
            const isScanner =
              name.includes('scan') ||
              name.includes('perfection') ||
              name.includes('lide') ||
              name.includes('imaging') ||
              (u.device_class && u.device_class.toLowerCase().includes('image'));
            if (isScanner) {
              const id = 'usb-' + (u.serial_num || u._name).toLowerCase().replace(/[^a-z0-9]/g, '-');
              if (!seenIds.has(id)) {
                seenIds.add(id);
                devices.push({
                  id,
                  name: u._name,
                  manufacturer: u.manufacturer || 'USB Imaging Device',
                  interface: 'USB Direct',
                  status: 'Ready',
                  maxDpi: 4800,
                  isPrinterScanner: true,
                });
              }
            }
            if (u._items) findUsbScanners(u._items);
          }
        };

        if (Array.isArray(data.SPUSBDataType)) {
          findUsbScanners(data.SPUSBDataType);
        }
      }
    } catch (e) {
      console.warn('macOS hardware profiler note:', e.message);
    }
  } else if (platform === 'linux') {
    // 3. Query Linux SANE
    try {
      const { stdout } = await execPromise('scanimage -L', { timeout: 3000 });
      const lines = stdout.split('\n');
      for (const line of lines) {
        const match = line.match(/device `([^']+)' is a (.+)/);
        if (match && !seenIds.has(match[1])) {
          seenIds.add(match[1]);
          devices.push({
            id: match[1],
            name: match[2].trim(),
            interface: 'SANE',
            status: 'Ready',
            maxDpi: 2400,
            isPrinterScanner: true,
            isDefault: devices.length === 0,
          });
        }
      }
    } catch (e) {
      console.warn('Linux SANE scanimage note:', e.message);
    }
  }

  // Sort so default printer-cum-scanner is first in the list
  devices.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));

  return devices; // Strictly genuine devices attached. Empty if none attached.
});

// Hardware Scan Acquisition (WIA on Windows, SANE on Linux, or AirScan/dialog)
ipcMain.handle('scanner:acquire', async (event, options = {}) => {
  const platform = process.platform;
  const dpi = options.dpi || 300;
  const colorMode = options.colorMode === 'Grayscale' ? 2 : 1; // 1 = Color, 2 = Grayscale
  const targetId = options.deviceId || '';
  const tempOutputFile = path.join(app.getPath('temp'), `podoload_scan_${Date.now()}.jpg`);

  if (platform === 'win32') {
    try {
      const psScript = `
$temp = "${tempOutputFile.replace(/\\/g, '\\\\')}"
$target = "${targetId.replace(/"/g, '`"')}"
$scanned = $false
$errMsg = ""

# Ensure Windows Image Acquisition (WIA) service is active
try {
  Get-Service stisvc | Where-Object { $_.Status -ne 'Running' } | Start-Service -ErrorAction SilentlyContinue
} catch {}

function Get-WiaPropVal($obj, $propName, $propId) {
  if (-not $obj -or -not $obj.Properties) { return "" }
  try {
    $val = $obj.Properties.Item($propName).Value
    if ($val) { return [string]$val }
  } catch {}
  try {
    $val = $obj.Properties[$propName].Value
    if ($val) { return [string]$val }
  } catch {}
  try {
    $val = $obj.Properties.Item($propId).Value
    if ($val) { return [string]$val }
  } catch {}
  return ""
}

# 1. Try programmatic WIA DeviceManager
try {
  $dm = New-Object -ComObject WIA.DeviceManager -ErrorAction SilentlyContinue
  if ($dm -and $dm.DeviceInfos) {
    $dev = $null
    $infos = $null
    try { $infos = @($dm.DeviceInfos) } catch { $infos = @() }

    if ($infos.Length -gt 0) {
      # 1. Match by exact DeviceID
      if ($target -and $target -ne "default" -and -not $target.StartsWith("printer-")) {
        foreach ($info in $infos) {
          if ($info.DeviceID -eq $target) {
            $dev = try { $info.Connect() } catch { $null }
            if ($dev) { break }
          }
        }
      }

      # 2. Match by printer / scanner friendly name keywords (e.g. epson, l3210, etc.)
      if (-not $dev -and $target) {
        $cleanTarget = $target.Replace("printer-", "").Replace("-", " ").ToLower()
        $keywords = $cleanTarget.Split(" ") | Where-Object { $_.Length -gt 2 }
        foreach ($info in $infos) {
          $devName = (Get-WiaPropVal $info "Name" 7).ToLower()
          $devDesc = (Get-WiaPropVal $info "Description" 4).ToLower()
          $combined = "$devName $devDesc"
          $matched = $false
          foreach ($kw in $keywords) {
            if ($combined.Contains($kw)) { $matched = $true; break }
          }
          if ($matched) {
            $dev = try { $info.Connect() } catch { $null }
            if ($dev) { break }
          }
        }
      }

      # 3. Match default / first WIA scanner (Type = 1)
      if (-not $dev) {
        foreach ($info in $infos) {
          try {
            $type = $info.Type
            if ($type -eq 1 -or -not $type) {
              $dev = try { $info.Connect() } catch { $null }
              if ($dev) { break }
            }
          } catch {}
        }
      }

      # 4. Fallback to any imaging device in DeviceInfos
      if (-not $dev -and $infos.Length -gt 0) {
        $dev = try { $infos[0].Connect() } catch { $null }
      }

      if ($dev) {
        # Select Flatbed glass (3088 = 2) for flatbed scanners and printer-cum-scanners (e.g. Epson L3210)
        try { $dev.Properties.Item("3088").Value = 2 } catch {}
        try { $dev.Properties.Item("3097").Value = 1 } catch {}

        $item = $null
        try { $item = $dev.Items.Item(1) } catch {}
        if (-not $item) {
          try { $item = $dev.Items[1] } catch {}
        }
        if (-not $item) {
          try {
            foreach ($subItem in $dev.Items) {
              $item = $subItem
              break
            }
          } catch {}
        }

        if ($item) {
          try { $item.Properties.Item("6146").Value = ${colorMode} } catch {}
          try { $item.Properties.Item("6147").Value = ${dpi} } catch {}
          try { $item.Properties.Item("6148").Value = ${dpi} } catch {}

          $image = $null
          $transferErr = ""
          # Transfer: Universal BMP format first (required by WIA specs for all drivers), then PNG, then JPEG, then default
          try {
            $image = $item.Transfer("{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}")
          } catch {
            try {
              $image = $item.Transfer("{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}")
            } catch {
              try {
                $image = $item.Transfer("{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}")
              } catch {
                try {
                  $image = $item.Transfer()
                } catch {
                  $transferErr = $_.Exception.Message
                }
              }
            }
          }

          if ($image) {
            if (Test-Path $temp) { Remove-Item $temp -Force }
            $image.SaveFile($temp)
            $scanned = $true
          } elseif ($transferErr) {
            $errMsg = "Scanner transfer error: $transferErr"
          }
        }
      }
    }
  }
} catch {
  $errMsg = $_.Exception.Message
}

# 2. Method 2: Fallback to WIA.CommonDialog ShowAcquireImage
# CRITICAL: Always runs if programmatic connection has not yet produced an image
if (-not $scanned) {
  try {
    $cd = New-Object -ComObject WIA.CommonDialog -ErrorAction SilentlyContinue
    if ($cd) {
      $img = $null
      try {
        # ShowAcquireImage(1=Scanner, 1=Color/2=Grayscale, 131072=Quality, BMP GUID, AlwaysSelect=false, UseDeviceProps=true, CancelError=false)
        $img = $cd.ShowAcquireImage(1, ${colorMode}, 131072, "{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}", $false, $true, $false)
      } catch {
        try {
          $img = $cd.ShowAcquireImage(1, 1, 0, "", $false, $true, $false)
        } catch {}
      }
      if ($img) {
        if (Test-Path $temp) { Remove-Item $temp -Force }
        $img.SaveFile($temp)
        $scanned = $true
        $errMsg = ""
      }
    }
  } catch {}
}

# 3. Method 3: Diagnostic analysis if still not scanned
if (-not $scanned -and -not $errMsg) {
  # Check if printer is installed in Windows
  $foundPrinter = $null
  try {
    $foundPrinter = Get-CimInstance Win32_Printer | Where-Object { $_.Name -like "*epson*" -or $_.Name -like "*l3210*" -or $_.Name -like "*l3250*" -or $_.Name -like "*hp*" -or $_.Name -like "*canon*" } -ErrorAction SilentlyContinue | Select-Object -First 1
  } catch {}

  if ($foundPrinter) {
    $errMsg = "Printer '$($foundPrinter.Name)' is ready, but its optical scanner driver (Epson Scan 2 / WIA driver) was not detected by Windows. Please install or re-run 'Epson Scan 2' setup to enable scanner automation."
  } else {
    $errMsg = "No optical scanner hardware responded. Please ensure your printer-cum-scanner is powered ON and connected via USB or Wi-Fi."
  }
}

if ($scanned -and (Test-Path $temp)) {
  Write-Output "SUCCESS"
} else {
  Write-Output "FAILED:$errMsg"
}
      `;

      let runResult = null;
      try {
        runResult = await runPowerShell(psScript, 60000, false);
      } catch (err64) {}

      // If default 64-bit PowerShell fails or returns FAILED, attempt via 32-bit SysWOW64 PowerShell
      // Essential for 32-bit WIA minidrivers (such as Epson L3210 / Epson Scan 2)
      if (!runResult || !runResult.stdout || !runResult.stdout.includes('SUCCESS')) {
        try {
          const runResult32 = await runPowerShell(psScript, 60000, true);
          if (runResult32 && runResult32.stdout && runResult32.stdout.includes('SUCCESS')) {
            runResult = runResult32;
          } else if (runResult32 && runResult32.stdout && !runResult) {
            runResult = runResult32;
          }
        } catch (err32) {}
      }

      const stdout = (runResult && runResult.stdout) ? runResult.stdout : '';
      if (stdout && stdout.includes('SUCCESS') && fs.existsSync(tempOutputFile)) {
        const buffer = fs.readFileSync(tempOutputFile);
        let mime = 'image/jpeg';
        let ext = 'jpg';
        if (buffer[0] === 0x42 && buffer[1] === 0x4D) {
          mime = 'image/bmp';
          ext = 'bmp';
        } else if (buffer[0] === 0x89 && buffer[1] === 0x50) {
          mime = 'image/png';
          ext = 'png';
        }
        const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
        try { fs.unlinkSync(tempOutputFile); } catch {}
        return {
          success: true,
          dataUrl,
          filename: `scan_${Date.now()}.${ext}`,
          deviceName: options.deviceName || 'System Flatbed Scanner',
        };
      } else {
        const errDetail = stdout.replace('FAILED:', '').trim();
        return {
          success: false,
          error: errDetail || 'Scanner did not return image data. Check power, cable connection, and paper placement.',
        };
      }
    } catch (err) {
      let rawErr = (err && err.message) ? err.message : 'WIA scan acquisition execution failed.';
      if (rawErr.includes('Command failed:')) {
        const lines = rawErr.split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('Command failed: powershell'));
        if (lines.length > 0) {
          rawErr = lines.join(' ');
        }
      }
      return {
        success: false,
        error: rawErr,
      };
    }
  }

  return {
    success: false,
    error: `Hardware scanner automation is supported natively on Windows. On ${platform}, please import the scanned image file directly.`,
  };
});

// System Installed Printers Query
ipcMain.handle('system:get-printers', async () => {
  if (process.platform === 'win32') {
    try {
      const psScript = `Get-CimInstance Win32_Printer | Select-Object Name, DriverName, PortName, Default | ConvertTo-Json -Compress`;
      const { stdout } = await runPowerShell(psScript, 6000);
      if (stdout && stdout.trim()) {
        const parsed = JSON.parse(stdout.trim());
        const list = Array.isArray(parsed) ? parsed : [parsed];
        return list.map((p) => ({
          name: p.Name,
          driverName: p.DriverName,
          portName: p.PortName,
          isDefault: Boolean(p.Default),
          status: 'Ready',
        }));
      }
    } catch (e) {
      console.warn('Error querying printers:', e.message);
    }
  }
  return [];
});

ipcMain.handle('system:get-default-printer', async () => {
  if (process.platform === 'win32') {
    try {
      const psScript = `(Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true }).Name`;
      const { stdout } = await runPowerShell(psScript, 4000);
      if (stdout && stdout.trim()) return stdout.trim();
    } catch (e) {}
  }
  return null;
});

// Native Scanner File Selection Dialog
ipcMain.handle('scanner:open-file-dialog', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Original Scanner Image File',
    filters: [
      {
        name: 'Scanner Images',
        extensions: ['png', 'jpg', 'jpeg', 'tif', 'tiff', 'bmp', 'webp'],
      },
    ],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) return null;

  const filePath = result.filePaths[0];
  const fileBuffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const mime =
    ext === 'png'
      ? 'image/png'
      : ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'bmp'
      ? 'image/bmp'
      : 'image/png';
  const dataUrl = `data:${mime};base64,${fileBuffer.toString('base64')}`;

  return {
    dataUrl,
    filename: path.basename(filePath),
    sizeBytes: fileBuffer.length,
  };
});

ipcMain.handle('system:get-fonts', async () => {
  const fontFamilies = new Set();
  const os = require('os');
  const home = os.homedir();
  const dirs =
    process.platform === 'darwin'
      ? ['/System/Library/Fonts', '/System/Library/Fonts/Supplemental', '/Library/Fonts', path.join(home, 'Library/Fonts')]
      : process.platform === 'win32'
        ? [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts')]
        : ['/usr/share/fonts', path.join(home, '.local/share/fonts'), path.join(home, '.fonts')];

  const cleanFontName = (filename) => {
    let base = filename.replace(/\.(ttf|otf|ttc|dfont|woff2?)$/i, '');
    base = base
      .replace(/[-_](Regular|Bold|Italic|Oblique|Light|Medium|SemiBold|ExtraBold|Black|Thin|Heavy|Condensed|Narrow|Book|Roman|MT|PS|Std|Pro)$/i, '')
      .replace(/\s+(Regular|Bold|Italic|Oblique|Light|Medium|SemiBold|ExtraBold|Black|Thin|Heavy)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .trim();
    return base;
  };

  const scanDir = (dir, depth) => {
    if (depth > 2 || !fs.existsSync(dir)) return;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          scanDir(path.join(dir, entry.name), depth + 1);
        } else if (/\.(ttf|otf|ttc|dfont)$/i.test(entry.name) && !entry.name.startsWith('.')) {
          const cleaned = cleanFontName(entry.name);
          if (cleaned && cleaned.length >= 2 && !/^SF[A-Z]/.test(cleaned) && !/^LastResort/i.test(cleaned)) {
            fontFamilies.add(cleaned);
          }
        }
      }
    } catch {
      // Ignore unreadable system font folders
    }
  };

  for (const d of dirs) scanDir(d, 0);
  return Array.from(fontFamilies).sort((a, b) => a.localeCompare(b));
});

ipcMain.handle('app:get-version', () => {
  return {
    version: '1.0.58',
    platform: process.platform,
    arch: process.arch,
    algorithm: 'v2.0.0-CLINICAL-TOE-PRESERVED',
  };
});

ipcMain.handle('app:quit', () => {
  app.quit();
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
