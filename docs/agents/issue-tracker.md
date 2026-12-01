# GitHub issue tracker

Publish new specs and issues to [InfinityCube's GitHub issue tracker](https://github.com/tobyhede/infinity-cube/issues). Use `gh` from this clone, or pass `-R tobyhede/infinity-cube` from elsewhere. Search for an existing issue before creating one.

## Work with issues

| Task | Command |
| --- | --- |
| Search issues, including closed ones | `gh issue list --state all --search "<terms>" --limit 100` |
| List open issues with a triage label | `gh issue list --state open --label "<label>" --limit 100` |
| Fetch a ticket with comments and labels | `gh issue view <number-or-url> --json number,title,body,state,labels,comments,url` |
| Publish a spec or ticket | `gh issue create --title "<title>" --body-file <file>` |
| Add a comment | `gh issue comment <number> --body-file <file>` |
| Change a triage label | `gh issue edit <number> --add-label "<new-label>" --remove-label "<old-label>"` |
| Close an issue | `gh issue close <number> --comment "<outcome>"` |

`gh issue list` defaults to 30 results. If results reach the limit, raise it, narrow the search, or use the paginated REST commands below. Split searches by date if they hit GitHub's search cap.

Publish one issue per implementation ticket and link it to its spec and blockers. Apply the labels in [Triage labels](triage-labels.md). When a pull request completes a ticket, put `Closes #<number>` in its description and let the merge close the ticket.

### REST commands when GraphQL is unavailable

If your session blocks GraphQL, use these `gh api` commands. Set `repo=tobyhede/infinity-cube`. Set `n` to the issue number and use the other shell variables for the search terms, labels, title, or body file as needed.

| Task | REST command |
| --- | --- |
| Search issues, including closed ones | `gh api --paginate -X GET search/issues -f q="repo:$repo is:issue $terms" -F per_page=100 --jq '.items[]'` |
| List open issues with a triage label | `gh api --paginate -X GET "repos/$repo/issues" -f state=open -f labels="$label" -F per_page=100 --jq 'map(select(has("pull_request") == false))[]'` |
| Fetch a ticket with comments and labels | `gh api "repos/$repo/issues/$n"` and `gh api --paginate "repos/$repo/issues/$n/comments"` |
| Publish a spec or ticket | `gh api -X POST "repos/$repo/issues" -f title="$title" -F "body=@$body_file"` |
| Add a comment | `gh api -X POST "repos/$repo/issues/$n/comments" -F "body=@$body_file"` |
| Change a triage label | Add with `gh api -X POST "repos/$repo/issues/$n/labels" -f "labels[]=$new_label"`. Remove with `gh api -X DELETE "repos/$repo/issues/$n/labels/$old_label"` if the old label is present. |
| Close an issue | Post the outcome as a comment, then run `gh api -X PATCH "repos/$repo/issues/$n" -f state=closed`. |

## Pull requests as a triage surface

**PRs as a request surface: no.**

## Wayfinder operations

The Matt Pocock Wayfinder skill uses a map issue to track an effort. The issue body lists notes, decisions so far, and work that is not yet clear enough to become a ticket.

- Create the Wayfinder map issue with the `wayfinder:map` label.
- Create each ticket as a GitHub sub-issue of the map issue. Apply one of `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, or `wayfinder:task`. If sub-issues are unavailable, list the tickets in order in the map issue body and add `Part of #<map>` to each ticket.
- Use GitHub issue dependencies for blockers. If dependencies are unavailable, add `Blocked by: #<number>` to the ticket body. A ticket is unblocked when all its blockers are closed.
- To find the next ticket, take the first open, unassigned, unblocked child in map issue order. Use `gh issue view <map-number> --json subIssues` and `gh issue view <child-number> --json state,assignees,blockedBy`. Check the state of each blocker before claiming the child.
- Claim the ticket with `gh issue edit <child-number> --add-assignee @me`. Record the outcome in a comment and close the ticket when the work is complete. If a pull request delivers the work, keep the ticket open until the merge closes it. Add the outcome and a link to the closed ticket under `## Decisions so far` in the map issue body.

For REST, list children with `gh api --paginate "repos/$repo/issues/$n/sub_issues"`. On each child, read the issue for its state and assignees, and list its blockers with `gh api --paginate "repos/$repo/issues/$n/dependencies/blocked_by"`. Claim the ticket with `gh api -X POST "repos/$repo/issues/$n/assignees" -f "assignees[]=$login"`. Set `login` to your GitHub login.

## Existing local records

Keep existing specs and delivery issues under `.scratch/` at their current paths so citations still work. This setup does not import those files into GitHub. The local roadmap reads only those files, and the status check for agent docs checks only local ticket citations. Neither tool reads GitHub issues.

Existing issue files use either `Status: resolved` or `**Status:** resolved`. A search for `^Status:` misses the bold form. Use `rg -i '^\*{0,2}Status:\*{0,2}[[:space:]]+' .scratch/` to find both. Read the issue body and its comments for deferred work even if the status is resolved. Historical `Tags:` lines record groups such as `release/v1` for the local roadmap.
