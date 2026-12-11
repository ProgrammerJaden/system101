param(
  [int]$Port = 8765
)

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$rootPrefix = $root.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")

Write-Output "Starting System101 local server on port $Port..."
$listener.Start()
Write-Output "System101 ready at http://127.0.0.1:$Port/"

$contentTypes = @{
  '.css' = 'text/css; charset=utf-8'
  '.html' = 'text/html; charset=utf-8'
  '.ico' = 'image/x-icon'
  '.js' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png' = 'image/png'
  '.sql' = 'text/plain; charset=utf-8'
  '.svg' = 'image/svg+xml'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
}

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    if ($request.HttpMethod -ne 'GET' -and $request.HttpMethod -ne 'HEAD') {
      $response.StatusCode = 405
      $response.Close()
      continue
    }

    $relativePath = [Uri]::UnescapeDataString($request.Url.AbsolutePath.TrimStart('/'))
    if ([string]::IsNullOrWhiteSpace($relativePath)) {
      $relativePath = 'index.html'
    }

    $filePath = [System.IO.Path]::GetFullPath((Join-Path $root $relativePath))
    if (!$filePath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or
      !(Test-Path -LiteralPath $filePath -PathType Leaf)) {
      $response.StatusCode = 404
      $response.Close()
      continue
    }

    $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
    $response.ContentType = if ($contentTypes.ContainsKey($extension)) {
      $contentTypes[$extension]
    } else {
      'application/octet-stream'
    }

    $bytes = [System.IO.File]::ReadAllBytes($filePath)
    $response.ContentLength64 = $bytes.Length
    try {
      if ($request.HttpMethod -eq 'GET') {
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } finally {
      $response.Close()
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
