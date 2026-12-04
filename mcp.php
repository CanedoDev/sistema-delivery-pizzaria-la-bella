<?php
declare(strict_types=1);

const PROTOCOL_VERSION = '2025-11-25';
const SITE_ORIGIN = 'https://pizzarialabellapetropolis.com.br';

function respond(int $status, ?array $body = null): void
{
    http_response_code($status);
    if ($body !== null) {
        header('Content-Type: application/json; charset=UTF-8');
        echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
    exit;
}

function rpcError(int $status, int|string|null $id, int $code, string $message): void
{
    respond($status, ['jsonrpc' => '2.0', 'id' => $id, 'error' => ['code' => $code, 'message' => $message]]);
}

function readJson(string $relativePath): array
{
    $raw = file_get_contents(__DIR__ . '/' . $relativePath);
    return json_decode($raw ?: '', true, 32, JSON_THROW_ON_ERROR);
}

function normalizeText(string $value): string
{
    $mapped = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', trim($value));
    return strtolower($mapped === false ? trim($value) : $mapped);
}

function toolOutput(array $tool, object $args): array
{
    foreach ($args as $key => $value) {
        $schema = $tool['inputSchema']['properties'][$key] ?? null;
        if (!$schema || !is_string($value) || preg_match_all('/./us', $value) > $schema['maxLength']) {
            throw new InvalidArgumentException('Verifique os campos da consulta.');
        }
    }

    $data = readJson('assets/agent-catalog.json');
    $store = $data['store'];
    switch ($tool['name']) {
        case 'ver_horario':
            return $store;
        case 'iniciar_pedido':
            return [
                'cardapio' => $store['menuUrl'],
                'whatsapp' => $store['whatsappUrl'],
                'instrucoes' => 'Escolha os itens no cardápio. Confira e envie a mensagem do pedido pelo WhatsApp.',
            ];
        case 'consultar_cardapio':
            $search = normalizeText($args->busca ?? '');
            $category = normalizeText($args->categoria ?? '');
            $matches = array_values(array_filter($data['items'], static function (array $item) use ($category, $search): bool {
                return ($category === '' || normalizeText($item['category']) === $category)
                    && str_contains(normalizeText($item['name'] . ' ' . $item['description']), $search);
            }));
            return [
                'currency' => $data['currency'],
                'pricingNote' => $data['pricingNote'],
                'total' => count($matches),
                'items' => array_slice($matches, 0, 20),
                'menuUrl' => $store['menuUrl'],
            ];
    }
    throw new InvalidArgumentException('Ferramenta desconhecida.');
}

header('Cache-Control: no-store');
$method = $_SERVER['REQUEST_METHOD'] ?? '';
$origin = $_SERVER['HTTP_ORIGIN'] ?? SITE_ORIGIN;
if ($origin !== SITE_ORIGIN) respond(403);
if ($method !== 'POST') {
    header('Allow: POST');
    respond(405);
}
$mediaType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if ($mediaType !== 'application/json') respond(415);
if (isset($_SERVER['HTTP_MCP_PROTOCOL_VERSION']) && $_SERVER['HTTP_MCP_PROTOCOL_VERSION'] !== PROTOCOL_VERSION) {
    rpcError(400, null, -32600, 'Versão de protocolo não suportada.');
}
$body = file_get_contents('php://input', false, null, 0, 8193);
if ($body === false || strlen($body) > 8192) respond(413);
try {
    $request = json_decode($body, false, 32, JSON_THROW_ON_ERROR);
} catch (JsonException $error) {
    rpcError(400, null, -32700, 'JSON inválido.');
}

if (!is_object($request) || ($request->jsonrpc ?? '') !== '2.0' || !is_string($request->method ?? null)
    || (isset($request->params) && !is_object($request->params))) {
    rpcError(400, null, -32600, 'Mensagem JSON-RPC inválida.');
}
if (!property_exists($request, 'id')) respond(202);
$id = $request->id;
if (!is_int($id) && !is_string($id)) rpcError(400, null, -32600, 'Identificador inválido.');

try {
    $params = $request->params ?? new stdClass();
    switch ($request->method) {
        case 'initialize':
            $legacyCard = readJson('.well-known/mcp/server-card.json');
            $result = [
                'protocolVersion' => PROTOCOL_VERSION,
                'serverInfo' => $legacyCard['serverInfo'],
                'capabilities' => $legacyCard['capabilities'],
            ];
            break;
        case 'ping':
            $result = new stdClass();
            break;
        case 'tools/list':
            $definitions = readJson('assets/agent-tools.json');
            foreach ($definitions as &$tool) {
                $tool['inputSchema']['properties'] = (object) $tool['inputSchema']['properties'];
            }
            unset($tool);
            $result = ['tools' => $definitions];
            break;
        case 'tools/call':
            $definitions = readJson('assets/agent-tools.json');
            $tool = current(array_filter($definitions, static fn(array $entry): bool => $entry['name'] === ($params->name ?? '')));
            $args = $params->arguments ?? new stdClass();
            if (!$tool || !is_object($args)) rpcError(200, $id, -32602, 'Ferramenta ou argumentos inválidos.');
            $output = toolOutput($tool, $args);
            $result = [
                'content' => [['type' => 'text', 'text' => json_encode($output, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)]],
                'structuredContent' => $output,
            ];
            break;
        default:
            rpcError(200, $id, -32601, 'Método desconhecido.');
    }
    respond(200, ['jsonrpc' => '2.0', 'id' => $id, 'result' => $result]);
} catch (InvalidArgumentException $error) {
    rpcError(200, $id, -32602, $error->getMessage());
} catch (Throwable $error) {
    rpcError(500, $id, -32603, 'Informações temporariamente indisponíveis.');
}
