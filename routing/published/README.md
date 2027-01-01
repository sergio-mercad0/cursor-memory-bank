Published snapshots of the user-authorized routing table.

`approved.json` is written only by `routing/approve.mjs --publish <repo-root>` after a human types `APPROVE` in an external terminal. Do not hand-edit it.

Until the first authorization, this folder has no `approved.json`. Consumer repos keep using roles; they do not copy slugs.
