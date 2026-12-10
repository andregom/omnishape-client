# OmniShape — Client

**[▶ Demo ao vivo](https://andregom.github.io/omnishape-client/)**

[![OmniShape: o mesmo grafo morfando entre nuvem 3D, lista, calendário, kanban e Gantt](docs/demo.gif)](https://andregom.github.io/omnishape-client/)

Cliente desktop *offline-first* do OmniShape: um único grafo de tarefas, notas, eventos e documentos que **morfa** entre seis visualizações — nuvem 3D, lista, calendário, kanban, Gantt e gaveta por prioridade — com animação contínua entre elas.

> A demo web roda inteiramente no navegador, com dados em memória e nós de exemplo. No app desktop (Tauri) os dados ficam num SQLite cifrado e sincronizam com o servidor.

## Stack

| Camada | Tecnologias |
|---|---|
| UI | React 19, React Three Fiber + drei (Three.js), Tailwind CSS 4, Zustand, i18next (pt-BR / en) |
| Desktop | Tauri v2 (Rust), `rusqlite` com **SQLCipher** (banco local cifrado) |
| Qualidade | TypeScript estrito, ESLint (react-hooks), Vitest |

## Arquitetura

Clean Architecture com dependências apontando para dentro:

```
src/
├── domain/        # entidades, portas e estratégias puras — sem React, Three, Tauri ou Zustand
│   ├── model/     # GraphNode, GraphEdge, OutboxEntry, contrato de sync
│   ├── port/      # IGraphRepository, IOutboxStore, ISyncGateway, ILayoutStrategy
│   ├── service/   # HlcClock (Hybrid Logical Clock)
│   └── strategy/  # um Strategy por layout: Cloud3D, List2D, Calendar, Kanban, Gantt, Drawer
├── application/   # casos de uso (ManageNode, MorphLayout) e SyncWorker
├── infra/         # adaptadores: Tauri/SQLCipher, memória, HTTP
└── ui/            # componentes R3F, store e composition root (wiring.ts)
```

Pontos de destaque:

- **Layouts como Strategy.** Cada visualização é uma função pura `nós → posições`; a UI só interpola entre alvos, então trocar de layout é uma animação, não uma troca de tela.
- **Composition root por ambiente.** `ui/wiring.ts` injeta SQLCipher no Tauri e repositórios em memória no navegador — o que torna esta demo possível sem nenhuma mudança no domínio.
- **Sync offline-first com HLC.** Toda mutação gera uma entrada de *outbox* carimbada por um Hybrid Logical Clock; o `SyncWorker` faz push/pull incremental por cursor de sequência, resolvendo conflitos por *last-writer-wins* sobre o timestamp HLC.
- **Contract-First.** Os tipos de sync espelham o contrato OpenAPI do servidor.
- **Fronteira verificada.** Um teste (`domainBoundary.test.ts`) falha se `domain/` importar React, Three, Tauri ou Zustand.

## Rodando localmente

Pré-requisitos: Node 24+, pnpm (versão em `package.json`), e para o desktop o toolchain Rust (`rust-toolchain.toml`).

```bash
pnpm install
pnpm dev            # web em http://localhost:1420 (dados em memória)
pnpm test           # Vitest
pnpm lint           # ESLint
pnpm tauri dev      # app desktop (requer OMNISHAPE_DB_KEY no ambiente)
```

`OMNISHAPE_DB_KEY` é a chave do SQLCipher e é **obrigatória** no app desktop; ela nunca é versionada. `VITE_SYNC_API_URL` aponta o sync para o servidor (padrão `http://localhost:8080`).

## Sobre este repositório

Este repositório é o pacote cliente extraído (com histórico) do monorepo do OmniShape, cujo servidor (Java 21 / Spring Boot) permanece privado. Por isso o botão **Sync** da demo retorna erro: não há servidor público.
