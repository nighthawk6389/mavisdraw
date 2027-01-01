# Bringing Miro boards over

Miro has no file of a board that another app can open, so MavisDraw reads a board through Miro's own
API, with the board owner's permission. Each person connects their own Miro, once, and can bring over
any board they can open there.

## Importing a board

1. Open the diagram the board should join. Choose **Search → Import from Miro…**, or **Import → From
   Miro…**, or paste the board's link in the Import dialog.
2. Connect Miro: sign in with it, or paste an access token (below), whichever the dialog offers.
3. Paste the board's link, or search your boards and choose one. **Import board**.

It joins the diagram as one step you can undo. To make a level of a frame, select it and choose
**Search → Put in a nested diagram**.

### With an access token

Any server can read Miro this way, with nothing to set up on it. You make a small app of your own in
Miro, which gives you a token:

1. In Miro, open [Your apps](https://miro.com/app/settings/user-profile/apps) and create a new app.
   Leave **Expire user authorization token** off: with it, the token stops working after an hour. (Miro
   asks for a Developer team to make apps in.)
2. Give the app the `boards:read` permission, and nothing else.
3. Click **Install app and get OAuth token**, and choose the team your boards are in.
4. Copy the access token it shows, and paste it in MavisDraw.

## What comes along

| On the board                     | Here                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Shapes, flowchart shapes too     | The shape that looks like it, with its colours, line, words and turn                               |
| Sticky notes                     | Sticky notes in their colour, written on as large as there's room for                              |
| Text                             | Text, wrapped where it was                                                                         |
| Frames                           | Frames, with what's in them                                                                        |
| Arrows                           | Arrows joined to the same spots, with their ends, style and words (several on one line become one) |
| Cards, app cards, embedded pages | A box with the title, what's under it, and the page's link                                         |
| Pictures                         | Pictures, made smaller when there are a great many                                                 |
| Documents                        | A box with the document's name                                                                     |
| Groups                           | Groups                                                                                             |
| Mind maps                        | Shapes joined by lines                                                                             |

Some of it stays in Miro, whose API doesn't share it: **tables, Kanban boards, pen drawings and
comments**, tags, and where an arrow's loose end is. When the import is done the dialog lists what it
had to leave. Miro doesn't say which of two overlapping things is on top either: the larger one goes
behind.

This has been tested against a stand-in for Miro made from its API's documentation, not yet with real
boards. See "Miro boards" in [BACKLOG.md](../BACKLOG.md) for what to look at first.

## Signing in with Miro (for whoever runs the server)

With a Miro app of its own, your server offers **Sign in with Miro**, and nobody needs a token:

1. In Miro, create an app as above, with the `boards:read` permission.
2. Add the redirect address `<APP_URL>/oauth/miro/callback.html` in its settings.
3. Set its **Client ID** and **Client secret** on the API server and restart it:

```sh
MIRO_CLIENT_ID=...
MIRO_CLIENT_SECRET=...
```

Miro may limit who can install an app it hasn't approved; its own pages say what applies.

| Setting                                |                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `MIRO_CLIENT_ID`, `MIRO_CLIENT_SECRET` | The Miro app. Without them, people paste a token                         |
| `MIRO_REDIRECT_URI`                    | Its redirect address, if it isn't `<APP_URL>/oauth/miro/callback.html`   |
| `MIRO_API_URL`, `MIRO_WEB_URL`         | Where Miro is, if it isn't `https://api.miro.com` and `https://miro.com` |

## How the connection is kept

- The token goes to your MavisDraw server and stays there, encrypted with a key made from
  `JWT_SECRET`; the browser never gets it back. Changing `JWT_SECRET` means connecting Miro again.
- It's only used to read: whose it is, the list of boards, and the board you choose.
- **Disconnect**, in the dialog, deletes it. Access given by signing in is ended in Miro too; a token
  you made yourself stays valid until you remove your app there.
