<?php
declare(strict_types=1);

$path = explode('?', $_SERVER['REQUEST_URI'] ?? '', 2)[0];
$pages = [
    '/' => 'index',
    '/cardapio' => 'cardapio',
    '/sobre' => 'sobre',
    '/contato' => 'contato',
    '/termos' => 'termos',
    '/privacidade' => 'privacidade',
];
if (!isset($pages[$path])) {
    http_response_code(404);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method !== 'GET' && $method !== 'HEAD') {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit;
}

$weights = [];
foreach (explode(',', $_SERVER['HTTP_ACCEPT'] ?? '') as $range) {
    [$type, $params] = array_pad(explode(';', $range, 2), 2, '');
    $type = strtolower(trim($type));
    if (!in_array($type, ['text/html', 'text/markdown', 'text/*', '*/*'], true)) continue;

    $weight = 1.0;
    if (preg_match('/(?:^|;)\s*q\s*=\s*([^;]*)/i', $params, $value)) {
        $quality = trim($value[1]);
        if (!preg_match('/^(?:0(?:\.[0-9]{0,3})?|\.[0-9]{1,3}|1(?:\.0{0,3})?)$/D', $quality)) continue;
        $weight = (float) $quality;
    }
    $weights[$type] = max($weights[$type] ?? 0.0, $weight);
}

$html = $weights['text/html'] ?? $weights['text/*'] ?? $weights['*/*'] ?? null;
$markdown = $weights['text/markdown'] ?? 0.0;
$serveMarkdown = $markdown > 0 && $markdown >= ($html ?? 0.0);

$slug = $pages[$path];
header('Vary: Accept');
header('Cache-Control: no-cache, no-store, must-revalidate');
header(
    'Link: </llms.txt>; rel="https://pizzarialabellapetropolis.com.br/llms.txt"; type="text/plain", '
    . '</' . $slug . '.md>; rel="alternate"; type="text/markdown"'
);

if (!$serveMarkdown && $html === 0.0) {
    http_response_code(406);
    exit;
}

if ($serveMarkdown && ($slug === 'termos' || $slug === 'privacidade')) {
    header('X-Robots-Tag: noindex, follow');
}

$format = $serveMarkdown ? 'markdown' : 'html';
$extension = $serveMarkdown ? 'md' : 'html';
header('Content-Type: text/' . $format . '; charset=UTF-8');
if ($method === 'GET') readfile(__DIR__ . '/' . $slug . '.' . $extension);
