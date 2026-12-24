# local_stackmatheditor — load tests (k6 and JMeter)

Smoke level for now: a handful of virtual users request the login page and the plugin's shipped
AMD module (`/lib/requirejs.php/-1/local_stackmatheditor/tex2max.js`, which serves exactly
`amd/build/tex2max.min.js`). Both plans are twins and assert the same things.

| File | Purpose |
|---|---|
| `stackmatheditor-smoke.js` | k6 plan; failed checks or thresholds make k6 exit non-zero |
| `stackmatheditor-smoke.jmx` | JMeter plan (properties `base_url`, `threads`, `rampup`, `loops`) |
| `check_jtl.py` | evaluates the JMeter result file — JMeter itself exits 0 even when every assertion failed |

## Run locally

```bash
make k6                                      # BASE_URL defaults to $CFG->wwwroot
make k6 BASE_URL=http://127.0.0.1:8000 VUS=10 DURATION=30s
make jmeter                                  # downloads JMeter 5.6.3 on first run (Java required)
make jmeter THREADS=10 LOOPS=20
```

The JMeter HTML dashboard ends up in `tests/load/jmeter-report/index.html`.

## Attempt load (k6 and JMeter twins)

`stackmatheditor-attempt.js` / `stackmatheditor-attempt.jmx`: every virtual user logs in as its
own seeded student (`sme_student01` …), starts or continues an attempt at "SME Load Plan Quiz" (ten
STACK questions on one page) and then repeatedly loads the attempt page and asks
`local_stackmatheditor_get_config` about its ten questions. Each question of this quiz has a
configuration only it has; both plans check that every answer holds the ten questions once, in the
order asked, each with its own value (#155) - a run that resolves nothing fails. An empty list is
asked for once per user, as a functional check that is not part of the measured load. Data:
`tests/playwright/seed.php` (idempotent, disposable test sites only).

```bash
make k6-attempt LOAD_VUS=10 LOAD_DURATION=60
make jmeter-attempt LOAD_VUS=10 LOAD_DURATION=60
```

Think time 1 s, 10 users and 60 s by default. Limits, the same in both plans (JMeter's percentiles
through `check_jtl.py --p95`):

| | 95th percentile | maximum |
|---|---|---|
| attempt page | 3 s | 8 s |
| get_config, 10 questions | 0.8 s | 3 s |

k6 also requires more than 99 % passed checks and less than 1 % failed requests; `check_jtl.py`
fails on any failed sample. The plans measure the server under parallel requests; that the number of
queries of one call does not grow with the list is `tests/unit/service_lists_155_test.php`.
