// Stand-ins for what release/install.sh meets when it looks up a desktop preview.

// The opening of a curl stand-in: it reads curl's arguments into the shell
// variables url, out (-o), headers (-D) and format (-w).
export const readCurlArguments =
  'while [ $# -gt 0 ]; do case "$1" in -D) headers="$2"; shift 2 ;; -o) out="$2"; shift 2 ;; -w) format="$2"; shift 2 ;; -*) shift ;; *) url="$1"; shift ;; esac; done';

// Shaped like GitHub's Atom feed of a branch: newest commit first, dated by its
// committer. The feed's own id and date precede the entries, and the commit
// message, which GitHub escapes, repeats the elements the installer reads.
export function commitFeed(source: string, updated = '2026-12-04T06:00:00Z'): string {
  const entry = (sha: string, date: string): string => `  <entry>
    <id>tag:github.com,2008:Grit::Commit/${sha}</id>
    <title>
        Say &lt;id&gt;tag:github.com,2008:Grit::Commit/${'c'.repeat(40)}&lt;/id&gt;
    </title>
    <updated>${date}</updated>
    <content type="html">&lt;updated&gt;1999-01-01T00:00:00Z&lt;/updated&gt;</content>
  </entry>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>tag:github.com,2008:/owner/repo/commits/desktop-preview</id>
  <updated>2026-12-05T00:00:00Z</updated>
${entry(source, updated)}
${entry('d'.repeat(40), '2026-12-03T06:00:00Z')}
</feed>
`;
}
