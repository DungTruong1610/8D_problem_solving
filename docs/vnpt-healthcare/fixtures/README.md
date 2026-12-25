# Fixtures

The fixtures stay with the code that reads them, so there is one copy: [`data/healthcare/fixtures/`](../../../data/healthcare/fixtures).

Cases: valid, dirty data, missing evidence, conflicting evidence, no precedent, repeated incident, wrong equipment id,
invalid timestamp, duplicate incident, incomplete corrective action, reopened case. Each carries `$expect`.

`npx tsx data/healthcare/validate.mjs` checks their shape and the computed downtime and conflicts. It does not run them
through the live pipeline.
