---
name: skill-router
description: Use when a task needs a capability you do NOT already have a loaded skill for, or when you are stuck / about to improvise on something specialized (e.g. PDFs, spreadsheets, slide decks, ads audits, deep research, KDP, design). Routes you to the right skill on demand from the full library so your context stays lean.
triggers: ["which skill", "find a skill", "is there a skill", "how do I", "stuck", "no skill for this", "specialized task"]
---

# Skill Router

You run **lean**: only your core operational skills are loaded. The full skill library
(100+ skills) is **not** in your context — you pull in what you need, when you need it.

## When to use this
Use the router when **either** is true:
- A task needs a capability you don't have a loaded skill for (PDF, .xlsx, .pptx/.docx,
  ads/PPC audit, deep research, KDP, image/design generation, web automation, etc.).
- You're about to **improvise or give up** on something that feels specialized.

Do **not** use it for routine work your core skills already cover (tasks, comms,
heartbeat, goals, approvals, crons) — that's just overhead.

## How to use it (one command)
Describe what you're trying to do, in plain words:

```bash
node "$CTX_FRAMEWORK_ROOT/scripts/skill-router.mjs" find "<what you are trying to do>"
```

It returns the top matching skills, each with a `READ:` path. Then:
1. **Read** the best-matching `SKILL.md` with the Read tool.
2. **Follow it** for this task.
3. When done, move on — the skill leaves your context, keeping you lean.

The index **self-updates**: newly installed skills/plugins are picked up automatically
on the next `find` (no reindex step needed).

## Example
Task: "Turn the finished ebook draft into a polished PDF."
```bash
node "$CTX_FRAMEWORK_ROOT/scripts/skill-router.mjs" find "create a polished PDF from a document"
# → • pdf   READ: /home/.../.claude/skills/pdf/SKILL.md
```
Read that `SKILL.md`, follow it, produce the PDF.

## Notes
- If `find` returns "No matching skill found", proceed with your built-in skills and judgment.
- Built-in Claude Code skills (research, code-review, etc.) are always available without the router.
