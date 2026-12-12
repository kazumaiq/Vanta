# Contributing to VANTA

## Development Workflow

1. Fork and clone the repository.
2. Install Node.js 24 LTS and .NET 10 LTS SDK.
3. Run `npm install` and `npm run db:migrate:local`.
4. Before opening a pull request, verify all checks pass:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run windows:test
npm run build
```

## Protocol Changes

The WebSocket wire protocol is defined in `packages/protocol/src/index.ts` and documented in `docs/PROTOCOL.md`. Any change must be mirrored in `apps/windows-agent/src/Vanta.Agent.Core/Protocol/ProtocolModels.cs` with round-trip tests on both sides.

## Security Policy

Do not commit secrets, `.pfx` certificates, `.dev.vars`, or `.env` files. Remote access capabilities must always default to off and require explicit user consent.
