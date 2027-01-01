[CmdletBinding()]
param(
 [string]$Destination = (Join-Path $env:LOCALAPPDATA 'RUNA-2'),
 [string]$Assets,
 [switch]$CPU,
 [switch]$Update
)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath($Destination)
$app=Join-Path $root 'Runa'
if($Update -and !(Test-Path $root)){throw 'Update requires an existing installation'}
if(Test-Path $root){
 if(!$Update -or !(Test-Path "$app\server.py") -or !(Test-Path "$root\RUNA.exe")){throw 'Use a new folder or specify -Update for a RUNA installation.'}
 if(Test-Path "$app\data\lock"){
  $handle=[IO.File]::Open("$app\data\lock",'Open','ReadWrite','None')
  $handle.Dispose()
 }
}
function Copy-RunaFolder($from,$to){
 & robocopy.exe $from $to /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD __pycache__
 if($LASTEXITCODE -ge 8){throw "Copy failed: $from"}
}
if(!$Update){
 New-Item -ItemType Directory -Force $app | Out-Null
 if($Assets){
  foreach($dir in @('runtime','lib','bin','models')){
   Copy-RunaFolder (Join-Path $Assets $dir) (Join-Path $app $dir)
  }
 }else{
  $python=py -3.12 -c "import sys;print(sys.base_prefix)"
  if(!$python){throw 'Python 3.12 with Tk required'}
  New-Item -ItemType Directory -Force "$app\runtime","$app\bin" | Out-Null
  Copy-Item "$python\*.dll","$python\python.exe","$python\pythonw.exe","$python\LICENSE.txt" "$app\runtime"
  foreach($dir in @('DLLs','tcl')){Copy-RunaFolder "$python\$dir" "$app\runtime\$dir"}
  & robocopy.exe "$python\Lib" "$app\runtime\Lib" /E /XJ /R:1 /W:1 /NFL /NDL /XD site-packages __pycache__ test tests
  if($LASTEXITCODE -ge 8){throw 'Runtime copy failed'}
  $packages=@()
  if(!$CPU){$packages+='nvidia-cublas-cu12==12.9.2.10'}
  & py -3.12 -m pip install --target "$app\lib" -r "$PSScriptRoot\requirements.txt" @packages
  if($LASTEXITCODE){throw 'pip failed'}
  Copy-Item "$app\lib\imageio_ffmpeg\binaries\ffmpeg-*.exe" "$app\bin\ffmpeg.exe"
  $models=@{
    small=@('Systran/faster-whisper-small','config.json','model.bin','tokenizer.json','vocabulary.txt')
    turbo=@('mobiuslabsgmbh/faster-whisper-large-v3-turbo','config.json','model.bin','tokenizer.json','vocabulary.json','preprocessor_config.json')
    meaning=@('Xenova/paraphrase-multilingual-MiniLM-L12-v2','tokenizer.json','onnx/model_quantized.onnx')
  }
  foreach($key in $models.Keys){
    $files=$models[$key]
    New-Item -ItemType Directory -Force "$app\models\$key"|Out-Null
    foreach($name in ($files | Select-Object -Skip 1)){
      $out=if($name.EndsWith('.onnx')){'model.onnx'}else{$name}
      & curl.exe -fsSL --retry 2 "https://huggingface.co/$($files[0])/resolve/main/$name" -o "$app\models\$key\$out"
      if($LASTEXITCODE){throw "Model download failed: $key"}
    }
  }
 }
}
if($Update -and (Test-Path "$app\data\library.json")){
 Copy-Item "$app\data\library.json" "$app\data\library-$([DateTime]::UtcNow.Ticks).bak"
}
Copy-Item "$PSScriptRoot\Runa\*.py","$PSScriptRoot\Runa\Launcher.cs" $app -Force
Copy-RunaFolder "$PSScriptRoot\Runa\ui" "$app\ui"
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 "/win32icon:$app\ui\runa.ico" "/out:$root\RUNA.exe" "$app\Launcher.cs"
if($LASTEXITCODE){throw 'Launcher build failed'}
Push-Location $app
try{
 & '.\runtime\python.exe' -B -c "import server,faster_whisper,onnxruntime;print(server.diagnostics())"
 if($LASTEXITCODE){throw 'Installation check failed'}
}finally{Pop-Location}
Write-Output "$root\RUNA.exe"


