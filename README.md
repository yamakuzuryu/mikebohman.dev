# mikebohman.dev

Portfolio site built with [Astro](https://astro.build) and deployed to GitHub Pages. Moving between pages plays a hyperspace jump, with the avatar zooming between the home page and the header logo.

## Commands

Requires Node.js 22.23.4 or newer.

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Dev server at http://localhost:4321 |
| `npm run check` | Type-check `.astro` and `.ts` files |
| `npm run build` | Build the static site into `dist/` |
| `npm run preview` | Serve `dist/` locally |

## Layout

```
src/assets/        avatar image
src/components/    Avatar, SiteHeader, SiteNav
src/layouts/       BaseLayout: head, hyperspace canvas, header
src/pages/         one file per URL
src/content/       Work page projects (Markdown)
src/scripts/       hyperspace effect, avatar, gaze, navigation
src/styles/        global CSS
public/            favicon, robots.txt, and CNAME copied to dist/
```

## Adding a project

Add a Markdown file to `src/content/projects/`. `order` sets its position on the Work page.

```md
---
title: Project name
description: One or two lines about it.
order: 4
---
```

## Publishing

`.github/workflows/deploy.yml` builds and deploys on every push to `main`. One-time setup:

1. In **Settings > Pages**, set **Source** to **GitHub Actions**. Verify the domain in your GitHub account settings, then set the custom domain to `mikebohman.dev` in Pages settings before changing DNS. The `public/CNAME` file is copied into `dist/`, but Actions deployments ignore it; the Pages setting is required.
2. At your DNS provider, replace any parking A records on the apex (`@`) with `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`. Optionally point the `www` CNAME at `yamakuzuryu.github.io`.
3. Push your changes to `main` and check the deployment under **Actions**. Turn on **Enforce HTTPS** once the certificate is available. DNS and certificate provisioning can take time; `.dev` domains require HTTPS.

## Browser support

The avatar zoom uses cross-document view transitions (Chrome/Edge 126+, Safari 18.2+). Other browsers still get the hyperspace jump. With reduced motion enabled, links navigate directly.

Press **Shift+H** or the rocket button to toggle hyperspace.
