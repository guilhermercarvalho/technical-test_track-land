# Máquina de Estados da Ordem de Serviço

Este documento descreve os estados possíveis de uma Ordem de Serviço (OS) e as transições permitidas entre eles, conforme implementado na entidade `OrdemServico`.

## Diagrama de Estados (Mermaid)

```mermaid
stateDiagram-v2
    [*] --> CRIADA
    CRIADA --> ALOCADA : alocar()
    CRIADA --> PENDENTE_ESTOQUE : marcarPendenteEstoque()
    CRIADA --> CANCELADA : cancelar()
    PENDENTE_ESTOQUE --> ALOCADA : alocar()
    PENDENTE_ESTOQUE --> CANCELADA : cancelar()
    ALOCADA --> CANCELADA : cancelar()
```

## Tabela de Transições Permitidas

| Estado Atual     | Estado Destino   | Método                    | Descrição                                                                 |
| ---------------- | ---------------- | ------------------------- | ------------------------------------------------------------------------- |
| (início)         | CRIADA           | `criar()`                 | Factory method que inicia o ciclo de vida                                 |
| CRIADA           | ALOCADA          | `alocar()`                | Estoque confirmou disponibilidade; OS alocada                             |
| CRIADA           | PENDENTE_ESTOQUE | `marcarPendenteEstoque()` | Estoque indisponível; OS aguarda reposição ou decisão do cliente          |
| CRIADA           | CANCELADA        | `cancelar()`              | Cliente cancela a OS antes de qualquer alocação                           |
| PENDENTE_ESTOQUE | ALOCADA          | `alocar()`                | Estoque ficou disponível novamente; OS alocada                            |
| PENDENTE_ESTOQUE | CANCELADA        | `cancelar()`              | Cliente decide cancelar após ser notificado da pendência                  |
| ALOCADA          | CANCELADA        | `cancelar()`              | Cliente desiste da OS mesmo após a reserva dos dispositivos, antes da instalação |

### Regras adicionais

- O estado **CANCELADA** é terminal: uma vez cancelada, a OS não pode mais transitar para outro estado. O método `cancelar()` é idempotente – se a OS já estiver cancelada, a chamada não gera erro nem eventos.
- **Transições permitidas** para `cancelar()`: a partir dos estados `CRIADA`, `PENDENTE_ESTOQUE` e `ALOCADA`. Ao cancelar uma OS alocada, o serviço de estoque é notificado através do evento `OrdemServicoCancelada` para liberar as reservas dos dispositivos.
- Não é permitido transitar de **ALOCADA** para **PENDENTE_ESTOQUE** (essa operação lança `StatusInvalidoException`).
- A transição **CRIADA → CANCELADA** é permitida, embora o fluxo principal de decisão do cliente seja a partir de `PENDENTE_ESTOQUE`.
- Eventos de domínio são emitidos nas transições: `OrdemServicoCriada` (criação), `OrdemServicoAlocada` (ao alocar), `OrdemServicoCancelada` (ao cancelar, inclusive a partir de `ALOCADA`).

## Referências

- Entidade: `src/modules/ordem-servico/domain/entities/ordem-servico.entity.ts`
- Testes unitários: `src/modules/ordem-servico/domain/entities/ordem-servico.entity.spec.ts`
