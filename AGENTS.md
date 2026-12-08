<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## PR のルール（オーナー指示）

- 画面に影響する変更の PR には、変更後の画面が分かるスクリーンショットを必ず貼ること。レビュアー（オーナー）が文字だけでは見た目を判断できないため、「PR を見ればどういう画面になるか分かる」状態にする。
- スクリーンショットは PR の説明やコメントへの添付として貼る。**リポジトリにはコミットしない**（画像ファイルを git 管理に含めない）。
- 画面変更のない PR（内部リファクタ、テストのみ等）はこの限りではないが、その旨を PR に一言書く。
