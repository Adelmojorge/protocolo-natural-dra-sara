# Protocolo Natural Dra. Sara + Xpertty

Página de vendas, checkout por Referência Multicaixa e o painel **Xpertty** para gerir vendas.

| Caminho | O que é |
|---|---|
| `/` | Página de vendas (vídeo + depoimentos) |
| `/checkout` | Checkout (dados, Referência Multicaixa, order bumps) |
| `/xpertty` | Painel Xpertty |

## Painel Xpertty
- **Dashboard**: faturamento, vendas aprovadas, valor pendente, ticket médio, gráfico diário e order bumps.
- **Vendas**: filtros por status, busca, aprovar/recusar/reembolsar, histórico, UTMs, WhatsApp do cliente, exportar CSV.
- **Produtos**: nome, preço, imagem, link de entrega e order bumps.
- **Pagamentos**: modo *manual* (entidade/referência da clínica + aprovação no painel) ou *ProxyPay* (referência única por pedido e aprovação automática pelo callback `/api/proxypay/callback`).
- **Integrações**: Meta Pixel + API de Conversões (Purchase com deduplicação), Utmify (pixel + API de pedidos), vídeo e tempo do botão da página de vendas.
- **Webhooks**: vários endpoints, escolha de eventos (`order.created`, `order.paid`, `order.refused`, `order.refunded`, `order.pending`), assinatura HMAC-SHA256 em `X-Xpertty-Signature`, botão de teste e registo de envios.

## Infra
- Vercel (estático + uma função em `api/index.js`).
- Banco: Upstash Redis via Vercel Storage (variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`).
- No primeiro acesso a `/xpertty` cria-se o email e a senha do administrador.

### Verificar assinatura de webhook (Node)
```js
const sig = crypto.createHmac('sha256', SEGREDO).update(rawBody).digest('hex');
if (sig !== req.headers['x-xpertty-signature']) return res.status(401).end();
```
