# MISTAKES.md

Mistakes that already happened in this repository, so they don't happen twice. AI coding tools read this before
planning a change, and the AI reviewer reads it before every review.

**When to add an entry:**

- a bug reached `main` that the AI reviewer missed (the PR or issue gets the `ai-missed` label);
- a reviewer or a person corrected the same kind of mistake twice;
- an AI coding tool did something it was told not to do.

**Rules:** keep entries short and specific to this repository. Merge repeats into one entry. Don't record one-off
tool failures or guesses. Each entry names a check that proves the mistake is gone. If the check can be automatic,
add it as a Semgrep rule or a test, and point to it from the entry.

The lead reviews this file every month, as part of tuning the reviewer (see `docs/part-2/ai-review-setup.md`).

## Entry format

```markdown
### [YYYY-MM-DD] Short title

**Mistake:** what went wrong, with the file or function.
**Root cause:** why it happened.
**Prevention:** the rule to follow next time (and the `AGENTS.md` or `REVIEW.md` rule it belongs to).
**Check:** the command, test or Semgrep rule that proves it's fixed.
**Found by:** reviewer / person / production, and the PR or issue number.
```

---

<!-- Entries go below, newest first. -->
