Add-Type -AssemblyName System.Speech

$voDir = "d:\SIDE PROJECTS\Billing Software\video\public\audio\vo"
if (!(Test-Path $voDir)) {
    New-Item -ItemType Directory -Path $voDir -Force | Out-Null
}

$scenes = @(
    @{
        File = "vo-scene1.wav"
        Text = "Why pay fifty thousand rupees upfront for legacy accounting software stuck in the 1990s? No more complex Tally shortcuts, fragile local files, or expensive Marg renewals. Meet Bharat Enterprise — the modern cloud billing platform built for Indian businesses, starting at just two hundred and ninety-nine rupees a month."
    },
    @{
        File = "vo-scene2.wav"
        Text = "Generate flawless GST invoices in under fifteen seconds. Calculate automatic tax splits, dispatch instant WhatsApp bills with dynamic UPI QR codes, and print on standard A4, half-sheet vouchers, or thermal rolls without wrestling printer drivers."
    },
    @{
        File = "vo-scene3.wav"
        Text = "Ditch pen-and-paper registers for real-time digital Khata. Customer balances update atomically down to the exact paisa. Record payments in one click, reconcile outstanding dues, and eliminate ledger disputes forever."
    },
    @{
        File = "vo-scene4.wav"
        Text = "Stop stock leakage with automated FIFO batch tracking. Guard against expiring products, manage inward supplier bills, and view real-time multi-branch sales analytics that show exactly what drives your profit."
    },
    @{
        File = "vo-scene5.wav"
        Text = "Built for scale and governed by a Zero-Trust Super Admin Control Plane. Manage multiple stores and enterprise tenants with five-level feature overrides, cryptographic SHA-256 audit logs, and audited read-only diagnostic support sessions."
    },
    @{
        File = "vo-scene6.wav"
        Text = "Ninety percent lower cost. Zero training required. Accessible from your phone, tablet, or PC with automated cloud backups. Run every store. Control every tenant. Launch your billing platform today."
    }
)

$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Stereo)

foreach ($scene in $scenes) {
    $outPath = Join-Path $voDir $scene.File
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.SelectVoice("Microsoft David Desktop")
    $synth.Rate = 1  # Crisp, confident studio delivery
    $synth.SetOutputToWaveFile($outPath, $format)
    $synth.Speak($scene.Text)
    $synth.Dispose()

    $fileInfo = Get-Item $outPath
    # 44100 samples/sec * 2 bytes/sample * 2 channels = 176400 bytes/sec
    # Subtract 44 bytes wav header
    $duration = ($fileInfo.Length - 44) / 176400.0
    Write-Output ("Generated: {0} ({1:N2}s, {2} bytes)" -f $scene.File, $duration, $fileInfo.Length)
}
