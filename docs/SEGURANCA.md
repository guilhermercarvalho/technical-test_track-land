# Segurança

## Controles implementados

| Controle | Implementação |
| --- | --- |
| Autenticação | JWT HS256 curto (15m default) + refresh token opaco com rotação |
| Refresh | hash SHA-256 no banco, expiry 7d, reuse detection revoga a família |
| Senhas | bcrypt (cost 10), nunca retornadas pela API |
| Autorização | `JwtAuthGuard`, `RolesGuard`/`AdminGuard`; cliente só acessa suas OS |
| Auditoria | `audit_logs` com ator, ação, recurso, IP e correlação |
| Idempotência | mensagens e `Idempotency-Key` HTTP |
| Rate limit | `UserThrottlerGuard` por `JWT sub` (fallback IP), storage Redis |
| Brute-force no login | 20 req/min por IP |
| Headers HTTP | `helmet` no bootstrap compartilhado |
| Validação de entrada | `ValidationPipe` com `whitelist` e `forbidNonWhitelisted` |
| CORS | `CORS_ORIGIN` configurável |
| Segredos | `.env`/`.env.production` ignorados; imagem Docker não copia `.env` |
| Exposição de infra | Postgres/Rabbit/Redis sem portas públicas no compose de produção |
| Swagger | desabilitável via `ENABLE_SWAGGER=false` |
| Dependências | Dependabot semanal + `pnpm audit --audit-level high` no CI |
| Supply chain | overrides para versões corrigidas quando a dependência pai fixa versão vulnerável |
| Imagens | build multi-stage, `USER node`, SBOM/provenance no CD |

## Checklist de produção

- [ ] `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD`, `REDIS_PASSWORD`,
      `JWT_SECRET`, `ADMIN_PASS` fortes e únicos.
- [ ] `.env.production` fora do Git e com permissão restrita (`chmod 600`).
- [ ] `CORS_ORIGIN` com a origem exata do frontend.
- [ ] TLS terminado no reverse proxy; HTTP redireciona para HTTPS.
- [ ] Portas 3000/3001 acessíveis apenas pelo proxy (o compose publica em
      `127.0.0.1`).
- [ ] Postgres/Rabbit/Redis sem exposição pública.
- [ ] `/metrics` restrito na borda (VPN/rede interna).
- [ ] `/docs` restrito ou `ENABLE_SWAGGER=false`.
- [ ] `SEED_DEMO_USERS=false` e `ESTOQUE_SEED=false`.
- [ ] Rotação de `JWT_SECRET` planejada (invalida tokens).
- [ ] Backups de Postgres testados.
- [ ] Alertas do Prometheus revisados.
- [ ] Imagens escaneadas (Trivy/Grype) antes do deploy.
- [ ] Logs sem dados sensíveis (tokens/senhas nunca são logados).
- [ ] Admin com senha gerenciada e, idealmente, MFA no proxy/VPN.

## Riscos e limitações conhecidas

1. **Sem MFA** e sem rotação automática de `JWT_SECRET`.
2. **RBAC simplificado**: roles `ADMIN`/`CLIENTE`; não há permissões finas
   (ex.: operador somente leitura).
3. **Auditoria não é WORM**: a tabela pode ser alterada por quem tem acesso ao
   banco; em produção real, envie para storage imutável/WORM.
4. **Sem secret manager**: variáveis de ambiente/Compose; em cloud, usar
   Vault/Secrets Manager/SSM.
5. **Sem WAF/mTLS**: responsabilidade da borda.
6. **Scan de imagem**: o CD publica SBOM/provenance; ainda recomendamos
   Trivy/Grype como gate de imagem (o audit de dependências está no CI).
7. **CSP do helmet**: se o Swagger UI for exposto, valide a política de conteúdo
   e restrinja a rota.
8. **Senhas de demo**: em dev são fixas (`dev-pass`); nunca use em produção.
9. **Idempotency-Key**: evita duplicidade de POST, mas a retenção é de 24h.

## Dados sensíveis

O domínio trabalha com IDs (`clienteId`, `veiculoId`, `perfilMonitoramentoId`) e
números de série. Não há PII além de `username`. Ainda assim, trate bancos e
backups como dados sensíveis.
