# The README's pictures and film

Everything in `docs/media` is the real app, driven by Playwright. After a change to how it looks, take
the pictures again rather than editing them:

```sh
docker compose up -d postgres                    # from the repository's root, once
cd apps/web
pnpm run media:capture                           # takes everything, into media/out
pnpm run media:compose                           # makes docs/media out of it (needs ffmpeg)
```

Either can do less: `pnpm run media:capture -g "two people"`, `pnpm run media:compose stills`
(or `hero`, or `film`).

| File                         | What it is                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage.ts`                   | People, their theme and look, the maps, and the stand-in GitHub                                                                                   |
| `ferry-repo.ts`              | The repository that's mapped, before and after its pull request                                                                                   |
| `maps/`                      | The two hand-arranged maps                                                                                                                        |
| `stills.capture.ts`          | The still pictures, light and dark                                                                                                                |
| `film.capture.ts`, `reel.ts` | The scenes of the film, and how they're filmed: the app's clock is held and moved on a frame at a time, so the film is smooth on any computer     |
| `compose.ts`, `moving.ts`    | The headline, captions, transitions, rounded corners and files (GitHub won't play a video from a repository, so the film is a moving picture too) |

The people, the company and the repository are made up. The GitHub in the pictures is the tests'
stand-in (`e2e-real/fake-github.mjs`): nothing is sent anywhere.
