# OmniShape — Client

**[▶ Demo ao vivo](https://andregom.github.io/omnishape-client/)**

[![OmniShape: o mesmo grafo morfando entre nuvem 3D, lista, calendário, kanban e Gantt](docs/demo.gif)](https://andregom.github.io/omnishape-client/)

Cliente desktop *offline-first* do OmniShape: um único grafo de tarefas, notas, eventos e documentos que **morfa** entre seis visualizações — nuvem 3D, lista, calendário, kanban, Gantt e gaveta por prioridade — com animação contínua entre elas.

> A demo web é um **build separado** (`VITE_APP_MODE=demo`): roda inteiramente no navegador, com nós de exemplo em memória, sem login e sem nenhuma chamada de rede. O app real exige conta, carrega o workspace do servidor e sincroniza (no desktop, os dados locais ficam num SQLite cifrado).

## Stack

| Camada | Tecnologias |
|---|---|
| UI | React 19, React Three Fiber + drei (Three.js), Tailwind CSS 4, Zustand, i18next (pt-BR / en) |
| Desktop | Tauri v2 (Rust), `rusqlite` com **SQLCipher** (banco local cifrado) |
| Qualidade | TypeScript estrito, ESLint (react-hooks), Vitest, Playwright (E2E) |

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
- **Contract-First.** Os tipos de wire são **gerados** do contrato OpenAPI do servidor (`pnpm gen:api`); um contrato alterado quebra o `tsc` onde importa.
- **Sessão JWT.** Um único `ApiClient` anexa o Bearer, faz refresh *single-flight* no 401 (o refresh é de uso único) e converte erros RFC 7807 em códigos estáveis.
- **Fronteira verificada.** Um teste (`domainBoundary.test.ts`) falha se `domain/` importar React, Three, Tauri ou Zustand.

## Rodando localmente

Pré-requisitos: Node 24+, pnpm (versão em `package.json`), e para o desktop o toolchain Rust (`rust-toolchain.toml`).

```bash
pnpm install
pnpm dev:demo       # versão demo em http://localhost:1420 (sem servidor)
pnpm dev            # app real em http://localhost:1420 (precisa do servidor em VITE_SYNC_API_URL)
pnpm test           # Vitest
pnpm lint           # ESLint
pnpm e2e            # Playwright: app real contra o servidor + build demo
pnpm tauri dev      # app desktop (requer OMNISHAPE_DB_KEY no ambiente)
```

`OMNISHAPE_DB_KEY` é a chave do SQLCipher e é **obrigatória** no app desktop; ela nunca é versionada. `VITE_SYNC_API_URL` aponta o app real para o servidor (padrão `http://localhost:8080`).

Em `pnpm dev` a sessão sobrevive a HMR e F5 (`sessionStorage` da aba); nos builds de produção ela fica só em memória.

O E2E sobe os próprios dev servers (`:1420` app, `:1421` demo) e **falha se a porta já estiver ocupada**, para nunca testar o código de outro checkout. Variáveis: `E2E_API_URL` (servidor), `E2E_APP_PORT` / `E2E_DEMO_PORT` (portas; o CORS do servidor precisa aceitar a porta do app) e `E2E_REUSE_SERVER=1` (reaproveitar um dev server já aberto, de propósito).

## Sobre este repositório

Este repositório é o pacote cliente extraído (com histórico) do monorepo do OmniShape, cujo servidor (Java 21 / Spring Boot) permanece privado. Por isso a demo pública usa o build `demo`, que não depende de servidor.
