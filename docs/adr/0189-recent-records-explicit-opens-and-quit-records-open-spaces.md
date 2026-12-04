# Recent records explicit opens and quit records the open Spaces

Status: accepted
Date: 2026-12-03
Refines: 0171, 0181

A person may quit with twelve Spaces open. Recent has room for ten. Using Recent to restore windows or to explain failures would lose two of the person's Spaces from the account of what happened.

At the beginning of an orderly quit the shell replaces the set to reopen with the Data sources of all open Space windows, including the window whose close triggered quit. Reading the set at launch preserves it. If restore is interrupted, the next ordinary launch tries that set again. If the person quits after only some windows reopened, that quit records just the open windows. A launch naming a folder opens it alone.

Recent records successful explicit opens, including an explicit request that focuses an existing window. Switching windows and automatic restore preserve its order. Remove takes effect when the shell saves the removal and affects only Recent.

Selecting a Recent entry asks to return to an existing Space. If its folder has disappeared or is empty, its SQLite file has disappeared, or its database cannot be reached or refuses the connection, the shell keeps the entry, explains why it could not open and offers Try again and Remove. This refines 0171's creation offer: explicitly choosing a missing or empty folder through Open Folder still offers creation. Offering creation from Recent could replace a moved Space with an empty one at its former address.

A Data source identifies a folder or SQLite file by its canonical path, and a PostgreSQL database by its URL, from which the shell removes the user-info password and every `password` and `sslpassword` parameter before the URL is kept or displayed. This refines 0181, which names only `password`; `sslpassword` is the passphrase of a client key and is as much a secret. In that form it can always be remembered, in Recent and in the set to reopen. The password belongs to the connection attempt. The shared opening path distinguishes a password request from a refusal. During an explicit open the Start window can ask for the password. During automatic restore the shell continues, then accounts for every skipped Space, including those outside Recent. This requires keeping the outcomes of the launch independently of the ten Recent entries.

Updating the set on each open and close could recover activity since the last quit, but would also let a partially completed restore overwrite the person's last complete quit. An orderly quit takes a fresh account of the open windows. A database skipped for lack of a password and a Space still connecting at quit both drop out of the set because neither had an open window. Reordering Recent as windows reopen would let connection speed determine which Space appears first. The desktop application instead preserves the last quit and the person's explicit opening order.
