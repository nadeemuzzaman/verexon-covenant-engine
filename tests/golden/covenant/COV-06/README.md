# COV-06 (High): Next.js 16.2.3 with published critical/high advisories

| Check | Main today | Expected |
|---|---|---|
| package.json next | 16.2.3 | >= 16.4.1 (War Room and PE Command Center run 16.5.1) |
| package.json eslint-config-next | 16.2.3 | same version as next |
| pnpm-lock.yaml next resolution | 16.2.3 | >= 16.4.1 |
| .github/dependabot.yml | absent | present (npm, weekly) |

Basis: GitHub Security Advisories for next (Server Actions DoS fixed 16.4.1, middleware/proxy bypass fixed 16.2.5/16.2.6/16.2.11, Image Optimization fixed 16.4.1); product-principles.md release checklist ("no known-vulnerable components").
