<#
  One-time setup of the camera PC (Windows 10/11).

  Run in PowerShell *as Administrator* from inside the vision folder:
      powershell -ExecutionPolicy Bypass -File setup_windows.ps1 -ApiUrl "https://your-site.vercel.app" -ApiKey "<VISION_API_KEY>"

  (Staff -> Cameras on the website shows this exact command with your values.)

  What it does:
    1. creates a Python virtual environment in .venv
    2. installs the AI + video libraries (GPU version if an NVIDIA card is found)
    3. writes config.yaml with the website address and key
    4. checks the website accepts the key
    5. registers a Windows task that starts the camera service when the PC
       boots (and restarts it if it crashes), then starts it now
  Uninstall:  powershell -ExecutionPolicy Bypass -File setup_windows.ps1 -Uninstall
#>
param(
  [string]$ApiUrl,
  [string]$ApiKey,
  [ValidateSet("yolo11n.pt", "yolo11s.pt")] [string]$Model = "",
  [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$TaskName = "RestaurantCameraService"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Here

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name like 'python%'" | Where-Object { $_.CommandLine -like "*table_watcher.py*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Host "Camera service removed. (The .venv folder and config.yaml were left in place.)" -ForegroundColor Green
  exit 0
}

if (-not $ApiUrl -or -not $ApiKey) {
  Write-Host "Usage: setup_windows.ps1 -ApiUrl https://your-site.vercel.app -ApiKey <VISION_API_KEY>" -ForegroundColor Yellow
  Write-Host "Copy the full command from the website: Staff -> Cameras -> 'How to set up the camera PC'."
  exit 1
}
$ApiUrl = $ApiUrl.TrimEnd("/")

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host "Please run PowerShell as Administrator (right-click -> Run as administrator) so the service can start automatically at boot." -ForegroundColor Yellow
  exit 1
}

# ---------------------------------------------------------------- Python
Step "Checking Python"
$py = $null
foreach ($cand in @("py -3.11", "py -3.12", "py -3.10", "python")) {
  try {
    $v = & cmd /c "$cand --version 2>&1"
    if ($LASTEXITCODE -eq 0 -and $v -match "Python 3\.(1[0-2])") { $py = $cand; break }
  } catch {}
}
if (-not $py) {
  Write-Host "Python 3.10-3.12 not found. Install Python 3.11 from https://www.python.org/downloads/ (tick 'Add python.exe to PATH'), then run this again." -ForegroundColor Red
  exit 1
}
Write-Host "Using $py ($v)"

Step "Creating virtual environment (.venv)"
if (-not (Test-Path ".venv\Scripts\python.exe")) { & cmd /c "$py -m venv .venv"; if ($LASTEXITCODE) { throw "venv failed" } }
$venvPy = Join-Path $Here ".venv\Scripts\python.exe"
& $venvPy -m pip install --quiet --upgrade pip

# ---------------------------------------------------------------- Libraries
$hasNvidia = $false
try { & nvidia-smi -L *> $null; $hasNvidia = ($LASTEXITCODE -eq 0) } catch {}
if ($hasNvidia) {
  Step "NVIDIA GPU found - installing GPU version of PyTorch (large download, a few minutes)"
  & $venvPy -m pip install --quiet torch torchvision --index-url https://download.pytorch.org/whl/cu124
} else {
  Step "No NVIDIA GPU - installing CPU version of PyTorch"
  & $venvPy -m pip install --quiet torch torchvision --index-url https://download.pytorch.org/whl/cpu
}
if ($LASTEXITCODE) { throw "PyTorch install failed" }
Step "Installing detection + video libraries"
& $venvPy -m pip install --quiet -r requirements.txt
if ($LASTEXITCODE) { throw "requirements install failed" }

if (-not $Model) { $Model = if ($hasNvidia) { "yolo11s.pt" } else { "yolo11n.pt" } }

# ---------------------------------------------------------------- Config
Step "Writing config.yaml"
$cfg = @"
# Written by setup_windows.ps1. Cameras, table zones and settings are managed
# on the website: Staff -> Cameras. This file only says how to reach it.
api_url: "$ApiUrl"
api_key: "$ApiKey"
model: "$Model"
"@
Set-Content -Path config.yaml -Value $cfg -Encoding UTF8

Step "Checking the website accepts the key"
try {
  $r = Invoke-WebRequest -Uri "$ApiUrl/api/vision/config" -Headers @{ Authorization = "Bearer $ApiKey" } -UseBasicParsing -TimeoutSec 20
  Write-Host "OK - connected to $ApiUrl" -ForegroundColor Green
} catch {
  $code = $_.Exception.Response.StatusCode.value__
  if ($code -eq 401) { Write-Host "The website rejected the key. Copy the command again from Staff -> Cameras." -ForegroundColor Red; exit 1 }
  Write-Host "Could not reach the website ($($_.Exception.Message)). Check the internet connection; the service will keep retrying." -ForegroundColor Yellow
}

Step "Downloading the AI model ($Model)"
& $venvPy -c "from ultralytics import YOLO; YOLO('$Model')"

# ---------------------------------------------------------------- Auto start
Step "Registering the camera service to start automatically"
New-Item -ItemType Directory -Force -Path (Join-Path $Here "logs") | Out-Null
$pyw = Join-Path $Here ".venv\Scripts\pythonw.exe"
$script = Join-Path $Here "table_watcher.py"
$logFile = Join-Path $Here "logs\watcher.log"
$action = New-ScheduledTaskAction -Execute $pyw -Argument "`"$script`" --config `"$(Join-Path $Here 'config.yaml')`" --log-file `"$logFile`"" -WorkingDirectory $Here
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal | Out-Null
Start-ScheduledTask -TaskName $TaskName

Write-Host "`nDone! The camera service is running and will start by itself whenever this PC turns on." -ForegroundColor Green
Write-Host "Next: open the website -> Staff -> Cameras. The 'Camera PC' dot turns green within ~20 seconds."
Write-Host "Log file: $logFile"
Write-Host "To see a live preview with the zones drawn, run:  .venv\Scripts\python table_watcher.py --show"
Write-Host "(stop the background task first: Stop-ScheduledTask $TaskName)"
