# unit

`@cannavaro-labs/unit`: a Submilli package for [Unit](https://www.unit.co/docs/api/)'s sandbox.

Built from Unit's public OpenAPI spec (unit-finance/openapi-unit-sdk @ b43eb48). Not Unit software. Sandbox only.

- [Package readme](packages/unit/README.md): credential, policy and capabilities.
- [Agent-facing documentation](packages/unit/docs/readme.md).
- [Example agents and rules](resources/fraud-agents.yaml) for a fictional "harbor" program (not applied anywhere).
- [Demo data and test plan](resources/seed-plan.md).

```sh
submilli build check --deny-warnings
submilli build test
```

Apache License 2.0; see [LICENSE](LICENSE).
