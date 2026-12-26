# `design-os-code2flow` Prompt & CLI Cookbook

Copy-paste recipes for **DESIGN:OS Code2Flow** (`skills/design-os-code2flow/SKILL.md`).

---

## 1. Generate & Scaffold

> "Scan this Next.js App Router repository with code2flow, then list every lint error and warning with its evidence."

## 2. Audit & Verify

> "Run code2flow lint on this React Router app. Explain each broken link and orphan screen, and say which ones are real."

## 3. Export & Automate

> "Add a CI step that runs code2flow scan and code2flow lint --fail-on error, and attach the output of code2flow lint --json to the pull request."

---

## 4. CLI & Diagnostic Commands

```bash
# Run deterministic offline self-check
python3 scripts/self_check.py

# Run primary domain verification / workflow
npm test

# Scan a project and lint the result (after npm run build)
node dist/cli/index.js scan path/to/repo
node dist/cli/index.js lint path/to/repo
```
