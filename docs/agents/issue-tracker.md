# GitHub issue tracker

Publish new specs and issues to [InfinityCube's GitHub issue tracker](https://github.com/tobyhede/infinity-cube/issues). Use `gh` from this clone, or pass `-R tobyhede/infinity-cube` from elsewhere. Search for an existing issue before creating one.

## Work with issues

| Task | Command |
| --- | --- |
| Search issues, including closed ones | `gh issue list --state all --search "<terms>"` |
| List open issues with a triage label | `gh issue list --state open --label "<label>"` |
| Fetch a ticket with comments and labels | `gh issue view <number-or-url> --json number,title,body,state,labels,comments,url` |
| Publish a spec or ticket | `gh issue create --title "<title>" --body-file <file>` |
| Add a comment | `gh issue comment <number> --body-file <file>` |
| Change a triage label | `gh issue edit <number> --add-label "<new-label>" --remove-label "<old-label>"` |
| Close an issue | `gh issue close <number> --comment "<outcome>"` |

Publish one issue per implementation ticket and link it to its spec and blockers. Apply the labels in [Triage labels](triage-labels.md). When a pull request completes a ticket, put `Closes #<number>` in its description.

## Pull requests as a triage surface

**PRs as a request surface: no.**

Triage GitHub issues, not pull requests.

## Wayfinding operations

- Create the map as one issue with the `wayfinder:map` label. Keep its Notes, Decisions-so-far, and Fog in the issue body.
- Create each ticket as a GitHub sub-issue of the map. Apply one of `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`. If sub-issues are unavailable, list the tickets in order in the map body and add `Part of #<map>` to each ticket.
- Use GitHub issue dependencies for blockers. If dependencies are unavailable, add `Blocked by: #<number>` to the ticket body. A ticket is unblocked when all its blockers are closed.
- To find the next ticket, take the first open, unassigned, unblocked child in map order. Claim it with `gh issue edit <number> --add-assignee @me`. Record the outcome in a comment, close the ticket, and link the decision from the map.

## Existing local records

Keep existing specs and delivery issues under `.scratch/` at their current paths so citations still work. This setup does not import those files into GitHub. The local roadmap still reads those files and does not list GitHub issues.

Existing issue files use either `Status: resolved` or `**Status:** resolved`. When reading them, accept both forms. Read the issue body and its comments for deferred work even if the status is resolved. Historical `Tags:` lines record groups such as `release/v1` for the local roadmap.
