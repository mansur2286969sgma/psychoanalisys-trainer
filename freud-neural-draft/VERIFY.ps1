$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Force -Path models,data,verification | Out-Null
function Invoke-DockerChecked {
    param([string[]]$DockerArgs, [string]$Log)
    & docker @DockerArgs 2>&1 | Tee-Object -FilePath $Log
    if ($LASTEXITCODE -ne 0) { throw "Docker failed with exit code $LASTEXITCODE; see $Log" }
}
Invoke-DockerChecked -DockerArgs @('version') -Log 'verification/docker-version.log'
Invoke-DockerChecked -DockerArgs @('build','-t','freud-neural-draft:cpu','.') -Log 'verification/build.log'
$mountModels = "type=bind,source=$PSScriptRoot\models,target=/app/models"
$mountData = "type=bind,source=$PSScriptRoot\data,target=/app/data"
Invoke-DockerChecked -DockerArgs @('run','--rm','--network','none','--mount',$mountModels,'--mount',$mountData,'freud-neural-draft:cpu') -Log 'verification/train.log'
Invoke-DockerChecked -DockerArgs @('run','--rm','--network','none','--mount',"$mountModels,readonly",'--mount',$mountData,'freud-neural-draft:cpu','python','predict.py','--length','800','--output','/app/data/generated-case.json') -Log 'verification/predict.log'
if (-not (Test-Path -LiteralPath 'models/model.pt')) { throw 'Weights missing on host' }
$generated = Get-Content -LiteralPath 'data/generated-case.json' -Raw | ConvertFrom-Json
if (-not $generated.synthetic -or $generated.text.Length -lt 800) { throw 'Generated output invalid' }
'Docker training, prediction and volume persistence verified.'
