# part-2-config

The AI review setup for the system's repository, laid out exactly as it would sit at that repository's root. It
lives in a folder here because this take-home repository holds documents only: live workflows at its root would fail
on every PR, with no code to test and no Bedrock access.

The write-up, covering setup, rules, guardrails and measurement, is
[docs/part-2/ai-review-setup.md](../docs/part-2/ai-review-setup.md).

Check it locally:

```bash
semgrep --test semgrep                                        # rule tests
semgrep scan --config semgrep --exclude semgrep --error .     # scan
node --test .github/scripts/                                  # gate script tests
actionlint .github/workflows/*.yml                            # workflow lint
```
