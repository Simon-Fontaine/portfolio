# Git rules

`main` is always deployable: Vercel builds the website from it on every push.

## One branch per change

Start every change from an up-to-date `main`, on a short-lived branch named
after its type: `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `chore/…`.
It goes back into `main` through a pull request, merged with **Squash and
merge**, so each change is one commit on `main`. Delete the branch afterwards.

```sh
git switch main && git pull
git switch -c fix/contact-copy
# … small commits …
git push -u origin fix/contact-copy
gh pr create --fill            # then "Squash and merge" on GitHub
git switch main && git pull && git branch -D fix/contact-copy
```

## Commits

[Conventional Commits](https://www.conventionalcommits.org), in English:
`type(scope): what changed`, imperative and short.

| Type | For |
| --- | --- |
| `feat` | something new for the user |
| `fix` | a bug fix |
| `refactor` | code that changes, behaviour that does not |
| `style` | formatting, no code change |
| `docs` | documentation only |
| `chore` | tooling, dependencies, housekeeping |

The scope is optional: `hub` (Carnet) or `portfolio` (the website).
For example `feat(hub): filter applications by channel`,
`fix(portfolio): broken anchor in the mobile menu`.

Keep commits small and focused, and leave the app working after each one:
`npm run lint`, `npm run typecheck` and, for the website, `npm run build`.

## Versions

Releases are tagged on `main` with [semantic versions](https://semver.org):
a feature bumps the minor version (`v1.1.0`), a fix the patch version
(`v1.0.1`). Each tag gets a short entry at the top of
[CHANGELOG.md](../CHANGELOG.md), and `package.json` carries the same number.

```sh
git switch main && git pull
git tag -a v1.0.1 -m "v1.0.1" && git push origin v1.0.1
```

## Before every push

The repository is public. Nothing private goes in: no phone number, no
e-mail address other than the public one, no names of contacts from the
applications, no `carnet.json`, no letters, no `.env*` file. Carnet's data
lives outside the repository (`Documents/Carnet`) and `.gitignore` catches a
stray copy, but read `git diff origin/main...HEAD` anyway.
