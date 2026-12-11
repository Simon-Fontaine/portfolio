# Portfolio and public CV

The source of [simonfontaine.com](https://simonfontaine.com): a bilingual
(French and English) portfolio with a CV that prints on one A4 page.

TanStack Start with static prerendering, React 19, TypeScript, Tailwind CSS 4,
served by Cloudflare Workers Static Assets.

## Commands

Node 22.23 or later (what the `cf` CLI asks for). The tests and the two
`npm run cv` / `og` scripts use the Chrome installed on the machine.

| Command           | What it does                                         |
| ----------------- | ---------------------------------------------------- |
| `npm run dev`     | Development server on <http://localhost:4319>        |
| `npm run build`   | Checks the content, then builds `.cloudflare/output` |
| `npm run preview` | Serves the build on <http://localhost:4320>          |
| `npm run check`   | Lint, format, types, build and the end-to-end tests  |
| `npm run format`  | Formats, sorting Tailwind classes                    |
| `npm run cv`      | Prints both CV PDFs into `public/cv/`                |
| `npm run og`      | Draws the social preview images into `public/og/`    |
| `npm run deploy`  | Builds and deploys to Cloudflare                     |

## Layout

```
src/
  content/     profile.json (the facts), site.json (how the site shows them),
               ui.ts (interface text, both languages)
  routes/      /{fr,en}, /{fr,en}/cv, /{fr,en}/privacy
  components/  site/ (header, footer, error pages), home/, ui/
  cv/          the A4 sheet: what it says (resolve.ts) and its markup
  lib/         content, schema, languages, SEO, theme, headers
  styles/      app.css (tokens, interaction), print.css (the sheet and print)
  server.ts    the Worker: "/" and unknown addresses
scripts/       content check, CV export, preview images, headers and sitemap
e2e/           Playwright tests at desktop, tablet and phone widths
cloudflare.config.ts   the Worker's name, entry and compatibility
```

A build goes to `.cloudflare/output/`, and the Worker's types are generated into
`.cloudflare/types/`. Neither is committed.

Every page is written to a file at build time. Cloudflare serves those files
without running the Worker, which only picks a language for `/` and answers
addresses that don't exist.

## Changing the content

1. Edit `src/content/profile.json` or `site.json`. The build validates both.
2. Run `npm run cv`. The build fails while the PDFs lag behind the content or
   the sheet.
3. After changing the name, headline or availability, run `npm run og`.
4. Run `npm run check`, then commit the PDFs and images with the change.

## Deploying

```sh
npx cf login            # once
npm run deploy          # checked build, then `cf deploy --prebuilt`
npx cf deploy --dry-run # builds and checks, uploads nothing
```

Deploy with `npm run deploy`: a bare `cf deploy` builds without checking that
the CV PDFs match the content.

Cloudflare's dashboard holds the rest:

- **`www`:** redirect `www.simonfontaine.com` to the bare domain with a
  redirect rule. The domain itself is attached by `cloudflare.config.ts`,
  which also turns the `workers.dev` and preview addresses off.
- **Leave the HTML alone:** keep Email Address Obfuscation and Rocket Loader
  off. Either would rewrite the pages and break their `mailto:` links or
  scripts.

The site sets no cookie and measures no audience.

## Licence

[GPL-3.0](LICENSE). The fonts (Bricolage Grotesque, Figtree, Source Sans 3) are
under the SIL Open Font License; the icons come from
[Papicons](https://github.com/PapillonApp/papicons), under the MIT licence.
