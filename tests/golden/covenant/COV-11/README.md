# COV-11 (Medium): floating-point error reports a breach at exactly the threshold

## Hand calculation
Upload in millions. Total debt 2.015m; quarterly EBITDA 0.100, 0.100, 0.100, 0.103m (LTM 0.403m); interest 0.1m a quarter.
- Total leverage: 2,015,000 / 403,000 = **5.00x exactly**, max 5.00x, compliant. Main: stored debt 2015000.0000000002, ratio 5.000000000000001, **Breach**, displayed as "5.00x" against "Max 5.00x".
- Interest cover: 403,000 / 400,000 = 1.0075x exactly against a 1.0075x minimum: compliant (guards the other comparison direction).

## Market basis
Agreements test the ratio "not to exceed 5.00:1"; a ratio equal to the limit complies. Certificates state ratios to two decimals; many agreements say ratios are calculated to two decimal places (rounding half up). A binary-float artefact must never decide compliance.

## Proposed fix
Round each scaled input to cents on import (`Math.round(v * factor * 100) / 100`); compare ratios after rounding to a tolerance (e.g. 1e-9 relative) or the agreement's stated precision; show more decimals near the threshold.
