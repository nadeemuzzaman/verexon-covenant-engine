# COV-05 (High): public repo with the starter template's MIT licence at the root

Static checks only. Visibility must be switched to Private by the owner (one click at https://github.com/nadeemuzzaman/verexon-covenant-engine/settings > Danger Zone > Change visibility); confirm by an anonymous `git ls-remote https://github.com/nadeemuzzaman/verexon-covenant-engine.git` returning "Repository not found".

| Check | Main today | Expected |
|---|---|---|
| Root LICENSE | "MIT License / Copyright (c) 2026 Abderrahim Ghazali / Permission is hereby granted, free of charge..." | Proprietary notice ("Copyright (c) 2026 Verexon Global Consulting (Pvt) Ltd. All rights reserved." or counsel's wording) |
| Starter MIT notice | only as the root licence | moved to THIRD_PARTY_NOTICES(.md) (MIT requires the notice to be kept with the starter's portions) |
| package.json | private: true, no licence field | unchanged (private: true; "license": "UNLICENSED" optional) |

Basis: MIT licence terms (notice must accompany copies of the licensed portions); a root MIT licence signals to any reader that the whole repository may be copied and sold. Wording of the proprietary notice to be confirmed by counsel.
