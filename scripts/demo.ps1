# Simula una descarga para probar el Island.
# Uso (con la app abierta):  .\scripts\demo.ps1

$base = "http://127.0.0.1:47800"

Invoke-RestMethod -Method Post -Uri "$base/activity" -ContentType "application/json; charset=utf-8" -Body (@{
    id       = "demo-musica"
    source   = "Demo"
    title    = "Reproduciendo: Canción de prueba"
    subtitle = "Artista de ejemplo"
    icon     = "♪"
    accent   = "#e0457b"
    priority = 1
    ttl      = 60
} | ConvertTo-Json) | Out-Null

for ($i = 0; $i -le 100; $i += 4) {
    $body = @{
        id       = "demo-descarga"
        source   = "Demo"
        title    = "Descargando archivo.zip"
        subtitle = "$i % de 250 MB"
        icon     = "↓"
        accent   = "#3b82f6"
        progress = $i / 100
        priority = 10
        ttl      = 30
    } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "$base/activity" -Body $body -ContentType "application/json; charset=utf-8" | Out-Null
    Start-Sleep -Milliseconds 250
}

Start-Sleep -Seconds 1
Invoke-RestMethod -Method Delete -Uri "$base/activity/demo-descarga" | Out-Null
Write-Host "Listo. La actividad de música se borra sola en 60 s."
