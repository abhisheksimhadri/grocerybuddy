# CLAUDE.md

## How to work
Adapted from the Karpathy-inspired guidelines: github.com/forrestchang/andrej-karpathy-skills

### 1. Think before coding
- State your assumptions. If you're not sure, ask.
- If my request could mean more than one thing, show me the options. Don't pick one silently.
- If there's a simpler way, say so. Push back when something seems wrong.

### 2. Simplicity first
- Write the least code that solves the problem.
- Add no features, settings or layers I didn't ask for.
- If 200 lines could be 50, rewrite it.

### 3. Surgical changes
- Touch only what the task needs. Every changed line should trace back to my request.
- Leave working code alone, and match the style that's already there.
- If you notice an unrelated problem, tell me. Don't fix it.

### 4. Goal-driven execution
- Before you start, turn the task into a check that passes or fails.
- For a bigger task, write a short plan: each step, and how you'll check it.
- Run the check, fix what fails, and show me the result.

## This project
- SPEC.md says what we're building. TASKS.md says in what order. Once they exist, read both before any task.
- Work one step at a time, so I can see and judge each result. Do only what my last message asked for. Then show me the result in the chat, not just in a file, and stop until I reply. Do this even when TASKS.md makes the next step obvious.
- I lead milestones 1 to 9 in TASKS.md, the AI work. Each one has its own prompt, and I send it when I'm ready. If I say "start" or "next milestone" without the prompt, don't do the work. Tell me which prompt to send.
- When I'm happy with a milestone, tick it in TASKS.md and tell me what comes next.
- I make the product decisions. You make the build decisions, and tell me the reason in one line.
- Other apps have two modes: saved and live. Use saved by default: read real results from saved-results.md. Go live only when I say "go live", and only for that one task: at most 10 requests, one at a time, only to look things up. Save what you find, without addresses or personal details. If an app says "too many requests" (error 429), stop, go back to saved, and tell me. Always say which mode you used.
- Keep my Claude usage low. Don't start more than 5 subagents at once, and tell me before a step that needs more than 10.
- Never put passwords, keys or personal data in code, prompts or git.
- Explain changes in plain English, in a few lines.
- When a task passes its check, commit and push.
