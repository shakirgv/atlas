@AGENTS.md

## Every UI text goes into `messages/en.json`

The owner translates `messages/en.json` in POEditor. For every change that adds, edits or removes a text a person can see (pages, buttons, labels, placeholders, `aria-label`s, toasts, error and validation messages, templates, badges, exports):

1. Make the same change in `messages/en.json`, in the same commit.
2. Don't translate. Edit only `en.json`; never create or edit another language file (`az.json` and the like) unless the owner asks.
3. Don't rename or move an existing key: its translation is lost. Edit the value in place. Delete a key only when its text is gone from the app.
4. Write whole sentences in ICU format, with named placeholders (`{name}`) and `plural` for counts. Don't build a sentence from several keys.
5. Reuse `common.*` and `units.*` before adding a duplicate.

The app doesn't read `en.json` yet: the code still holds its own English strings, so keep both in step. AI prompts, sample data, proper names, and month, weekday, country and language names (the locale supplies them) stay out of the file.

## Deploy every finished change to production

The owner has authorized this for every session in this project: when a change is finished, commit it and push it to production without asking. A preview is not enough.

1. Run `npx tsc --noEmit`, `npx eslint`, `npx vitest run` and `npx next build`. If one fails, fix it or report it to the owner. Don't deploy a failing change.
2. Commit the change.
3. Run `git push origin HEAD:claude/focused-bardeen-qfop4m`. Vercel deploys production from this branch, and every other branch only gets a preview.
4. If the push is rejected as not fast-forward, rebase on that branch and run the checks again. Never force-push.
5. Check that the deployment reaches `READY` with target `production`, then tell the owner. If you can't check it, say so.

If a permission check blocks the push, tell the owner and stop. Don't look for another way to deploy.
