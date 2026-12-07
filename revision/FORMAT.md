# Revision pack format

Each weekly pack is `revision/<year>-w<week>.json` and is listed in `revision/index.json`.

```json
{ "id": "2026-w50", "codeLanguage": "python",
  "topics": { "<topic id>": {
      "facts":  ["checked fact", "..."],
      "points": ["revision point", "..."],
      "cards":  [{ "q": "...", "a": "short answer" }],
      "qa":     [{ "q": "interview question", "a": "plain-English answer, no code inside", "code": "optional Python" }],
      "code":   "Python example for the topic" } },
  "noteFixes": [{ "topic": "<topic id>", "fix": "correction to her note" }] }
```

Rules
- All code is Python 3, and every topic has a `code` example.
- Never squeeze code into an answer sentence. Explain in words in `a` and put the code in `code`, on separate lines.
- When a question says write, implement, compute or check, its answer gets `code`.
- Run every code block (with a few asserts) before publishing.
